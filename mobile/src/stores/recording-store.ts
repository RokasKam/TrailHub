import * as Crypto from 'expo-crypto';
import { create } from 'zustand';

import type { TrackPoint } from '@/lib/types';
import { hikeDb, type StoredPoint } from '@/storage/hike-db';
import { importLegacyHikes } from '@/storage/import-legacy-hikes';
import { currentUserId } from '@/stores/account-store';
import { useSyncStore } from '@/stores/sync-store';

type RecordingStatus = 'idle' | 'recording' | 'paused';

type RecordingState = {
  status: RecordingStatus;
  /** Generated on the device when recording starts; the server uses it as the activity id (idempotent upload). */
  activityId: string | null;
  /** The account that started the recording; it uploads to that account only. */
  ownerId: string | null;
  trailId: string | null;
  /** The planned route being followed, if the hike was started from one. */
  routeId: string | null;
  trailName: string | null;
  /** The line to follow, drawn dashed on the map. Stored with the recording so it works offline. */
  guide: { latitude: number; longitude: number }[] | null;
  startedAtUtc: string | null;
  /** One array per stretch between pause/resume. */
  segments: TrackPoint[][];
  /** Starts recording, optionally following a Discover trail or (a day of) a planned route. */
  start: (follow?: { trail?: { id: string; name: string }; route?: { id: string; name: string; guide: { latitude: number; longitude: number }[] } }) => void;
  pause: () => void;
  resume: () => void;
  addPoints: (points: TrackPoint[]) => void;
  /** Hands the finished recording to the sync queue and resets. Returns the activity id. Throws if it can't be stored. */
  finish: (name: string, notes?: string) => string | null;
  discard: () => void;
  /** Makes `userId` the owner of a recording that has none (started by an app version that didn't record it). */
  claim: (userId: string) => void;
};

const initial = {
  status: 'idle' as const,
  activityId: null,
  ownerId: null,
  trailId: null,
  routeId: null,
  trailName: null,
  guide: null,
  startedAtUtc: null,
  segments: [],
};

/** Points the database refused (e.g. the phone is full). They're tried again with the next ones, and on finish. */
let unsaved: StoredPoint[] = [];

function saveUnsaved(activityId: string) {
  if (unsaved.length === 0) return;
  hikeDb.appendPoints(activityId, unsaved);
  unsaved = [];
}

function stored() {
  const hike = hikeDb.active();
  if (!hike || hike.status === 'pending') return initial;
  const { id, status, ownerId, trailId, routeId, trailName, guide, startedAtUtc, segment } = hike;
  return { status, activityId: id, ownerId, trailId, routeId, trailName, guide, startedAtUtc, segments: hikeDb.segments(id, segment + 1) };
}

/**
 * The active recording. Every change is written to the database, so a crash or the OS killing the app mid-hike
 * doesn't lose the track; the background location task appends to it via getState().
 */
export const useRecordingStore = create<RecordingState>()((set, get) => ({
  ...stored(),
  start: (follow) => {
    if (get().status !== 'idle') return;
    const recording = {
      status: 'recording' as const,
      activityId: Crypto.randomUUID(),
      ownerId: currentUserId(),
      trailId: follow?.trail?.id ?? null,
      routeId: follow?.route?.id ?? null,
      trailName: follow?.trail?.name ?? follow?.route?.name ?? null,
      guide: follow?.route?.guide ?? null,
      startedAtUtc: new Date().toISOString(),
    };
    const { activityId, ...hike } = recording;
    hikeDb.create({ ...hike, id: activityId });
    unsaved = [];
    set({ ...recording, segments: [[]] });
  },
  pause: () => {
    const { status, activityId, segments } = get();
    if (status !== 'recording' || !activityId) return;
    hikeDb.setState(activityId, 'paused', segments.length - 1);
    set({ status: 'paused' });
  },
  resume: () => {
    const { status, activityId, segments } = get();
    if (status !== 'paused' || !activityId) return;
    hikeDb.setState(activityId, 'recording', segments.length);
    set({ status: 'recording', segments: [...segments, []] });
  },
  addPoints: (points) => {
    const { status, activityId } = get();
    if (status !== 'recording' || !activityId || points.length === 0) return;
    const segments = get().segments.length ? [...get().segments] : [[]];
    const index = segments.length - 1;
    const current = segments[index];
    const lastTime = current.length ? Date.parse(current[current.length - 1].timestampUtc) : 0;
    // Location batches can arrive out of order or duplicated after the app wakes up.
    const fresh = points.filter((p) => Date.parse(p.timestampUtc) > lastTime).sort((a, b) => a.timestampUtc.localeCompare(b.timestampUtc));
    if (fresh.length === 0) return;
    unsaved.push(...fresh.map((p) => ({ ...p, segment: index })));
    try {
      saveUnsaved(activityId);
    } catch (e) {
      console.warn('GPS points not stored yet:', e instanceof Error ? e.message : e);
    }
    segments[index] = [...current, ...fresh];
    set({ segments });
  },
  finish: (name, notes) => {
    const { activityId, segments } = get();
    if (!activityId || segments.reduce((n, s) => n + s.length, 0) < 2) {
      get().discard();
      return null;
    }
    saveUnsaved(activityId);
    hikeDb.finish(activityId, name, notes ?? null);
    set(initial);
    useSyncStore.getState().reload();
    void useSyncStore.getState().flush();
    return activityId;
  },
  discard: () => {
    const { activityId } = get();
    if (activityId) hikeDb.remove(activityId);
    unsaved = [];
    set(initial);
  },
  claim: (userId) => {
    const { activityId, ownerId } = get();
    if (!activityId || ownerId) return;
    hikeDb.setOwner(activityId, userId);
    set({ ownerId: userId });
  },
}));

/** Resolves once hikes saved by older app versions have been moved into the database and the stores show them. */
export const hikesReady: Promise<void> = importLegacyHikes().then(() => {
  if (useRecordingStore.getState().status === 'idle') useRecordingStore.setState(stored());
  useSyncStore.getState().reload();
});
