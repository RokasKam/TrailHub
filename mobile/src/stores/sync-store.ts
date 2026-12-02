import { focusManager, onlineManager } from '@tanstack/react-query';
import { useMemo } from 'react';
import { create } from 'zustand';

import { api, ApiError, describeError } from '@/lib/api';
import { queryClient } from '@/lib/query-client';
import type { ActivitySummary } from '@/lib/types';
import { hikeDb, type StoredHike } from '@/storage/hike-db';
import { currentUserId, useAccountStore } from '@/stores/account-store';

/** A finished hike that isn't on the server yet. `rejected`: the server refused it (4xx), so it waits for the user. */
export type PendingActivity = StoredHike;

type SyncState = {
  /** Every account's hikes; show them through `usePendingHikes`, which leaves out other people's. */
  pending: PendingActivity[];
  syncing: boolean;
  /** Reads the waiting hikes from the database again. */
  reload: () => void;
  remove: (id: string) => void;
  /** Makes the signed-in account the owner of a hike that has none, and uploads it. */
  claim: (id: string) => void;
  flush: () => Promise<void>;
};

/**
 * Outbox for finished hikes. Uploads use PUT /api/activities/{id} with the id generated on the
 * device, so a retry after a timeout (upload succeeded, response lost) can never create a duplicate.
 * A hike only ever uploads to the account that recorded it; another account's hikes wait until that one signs in.
 */
export const useSyncStore = create<SyncState>()((set, get) => ({
  pending: hikeDb.pending(),
  syncing: false,
  reload: () => set({ pending: hikeDb.pending() }),
  remove: (id) => {
    hikeDb.remove(id);
    get().reload();
  },
  claim: (id) => {
    const userId = currentUserId();
    if (!userId || get().pending.find((p) => p.id === id)?.ownerId !== null) return;
    hikeDb.setOwner(id, userId);
    get().reload();
    void get().flush();
  },
  flush: async () => {
    const userId = currentUserId();
    if (get().syncing || !userId || !onlineManager.isOnline()) return;
    set({ syncing: true });
    try {
      for (const item of get().pending.filter((p) => p.ownerId === userId && !p.rejected)) {
        if (currentUserId() !== userId) break; // signed out, or someone else signed in, during the last upload
        try {
          await api<ActivitySummary>(`/api/activities/${item.id}`, {
            method: 'PUT',
            body: {
              name: item.name,
              trailId: item.trailId,
              routeId: item.routeId,
              notes: item.notes,
              segments: hikeDb.segments(item.id).filter((s) => s.length > 0),
            },
          });
          get().remove(item.id);
        } catch (error) {
          const rejected = error instanceof ApiError && error.isClientError && error.status !== 401;
          hikeDb.uploadFailed(item.id, describeError(error as Error), rejected);
          get().reload();
          if (!rejected) break; // network/server trouble: try again later, keep order
        }
      }
    } finally {
      set({ syncing: false });
      await queryClient.invalidateQueries({ queryKey: ['activities'] });
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
    }
  },
}));

/** The signed-in account's waiting hikes, plus any whose owner isn't known (they upload only after a `claim`). */
export function usePendingHikes(): PendingActivity[] {
  const pending = useSyncStore((s) => s.pending);
  const userId = useAccountStore((s) => s.userId);
  return useMemo(() => pending.filter((p) => p.ownerId === userId || p.ownerId === null), [pending, userId]);
}

// Flush whenever connectivity comes back, and whenever the app returns to the foreground: the phone can stay online
// while the server was down, and nothing else would retry until the next app start.
onlineManager.subscribe((online) => {
  if (online) void useSyncStore.getState().flush();
});
focusManager.subscribe((focused) => {
  if (focused) void useSyncStore.getState().flush();
});

/**
 * Resolves true once the hike has left the outbox (uploaded), or false when the current upload attempt
 * ends with it still waiting (offline, server trouble, rejected) or nothing happens within `timeoutMs`.
 */
export function waitForUpload(id: string, timeoutMs = 30_000): Promise<boolean> {
  return new Promise((resolve) => {
    let retried = false;
    const check = (s: { pending: PendingActivity[]; syncing: boolean }) => {
      const item = s.pending.find((p) => p.id === id);
      if (!item) return true;
      if (s.syncing) return null;
      // Enqueued while an earlier upload run was finishing, so that run skipped it: give it its own run.
      if (!retried && !item.lastError && onlineManager.isOnline()) {
        retried = true;
        setTimeout(() => void useSyncStore.getState().flush(), 0);
        return null;
      }
      return false;
    };
    const now = check(useSyncStore.getState());
    if (now !== null) return resolve(now);
    const timer = setTimeout(() => done(false), timeoutMs);
    const unsubscribe = useSyncStore.subscribe((s) => {
      const result = check(s);
      if (result !== null) done(result);
    });
    function done(result: boolean) {
      clearTimeout(timer);
      unsubscribe();
      resolve(result);
    }
  });
}
