import AsyncStorage from '@react-native-async-storage/async-storage';

import type { TrackPoint } from '@/lib/types';
import { hikeDb, type StoredPoint } from '@/storage/hike-db';

const RECORDING_KEY = 'active-recording';
const OUTBOX_KEY = 'activity-outbox';

type LegacyPending = { id: string; name: string; trailId: string | null; routeId?: string | null; notes: string | null; segments: TrackPoint[][]; lastError?: string | null; rejected?: boolean };
type LegacyRecording = {
  status: 'idle' | 'recording' | 'paused';
  activityId: string | null;
  trailId: string | null;
  routeId: string | null;
  trailName: string | null;
  guide: { latitude: number; longitude: number }[] | null;
  startedAtUtc: string | null;
  segments: TrackPoint[][];
};

const flatten = (segments: TrackPoint[][]): StoredPoint[] => segments.flatMap((points, segment) => points.map((p) => ({ ...p, segment })));

/** Reads an entry and deletes it only once everything in it has been stored in the database. */
async function importEntry<T>(key: string, store: (state: T) => void) {
  try {
    const json = await AsyncStorage.getItem(key);
    if (!json) return;
    store((JSON.parse(json) as { state: T }).state);
    await AsyncStorage.removeItem(key);
  } catch (e) {
    // Left in place, so nothing is lost and the next start tries again.
    console.warn(`Couldn't import ${key}:`, e instanceof Error ? e.message : e);
  }
}

/** Moves hikes saved by app versions that kept them in AsyncStorage. Those didn't record whose they are. */
export async function importLegacyHikes() {
  await importEntry<{ pending?: LegacyPending[] }>(OUTBOX_KEY, ({ pending }) => {
    for (const p of pending ?? []) {
      hikeDb.import(
        { id: p.id, ownerId: null, status: 'pending', name: p.name, notes: p.notes, trailId: p.trailId, routeId: p.routeId ?? null, lastError: p.lastError ?? null, rejected: p.rejected },
        flatten(p.segments),
      );
    }
  });
  await importEntry<LegacyRecording>(RECORDING_KEY, (r) => {
    if (r.status === 'idle' || !r.activityId) return;
    hikeDb.import(
      {
        id: r.activityId,
        ownerId: null,
        // Should a new recording have started already, keep the old one as a finished hike.
        status: hikeDb.active() ? 'pending' : r.status,
        name: r.trailName ?? 'Recorded hike',
        trailId: r.trailId,
        routeId: r.routeId,
        trailName: r.trailName,
        guide: r.guide,
        startedAtUtc: r.startedAtUtc,
        segment: Math.max(0, r.segments.length - 1),
      },
      flatten(r.segments),
    );
  });
}
