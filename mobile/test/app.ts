// Starting the app's data layer in a test. Each call is a fresh app start: every module loads again, while the
// SQLite database (see expo-sqlite.ts) keeps what earlier starts in the same test wrote.
import type AsyncStorageModule from '@react-native-async-storage/async-storage';

import type * as Api from '@/lib/api';
import type * as AccountStore from '@/stores/account-store';
import type * as RecordingStore from '@/stores/recording-store';
import type * as SyncStore from '@/stores/sync-store';
import type * as HikeDb from '@/storage/hike-db';
import type * as Query from '@tanstack/react-query';

export type App = Awaited<ReturnType<typeof startApp>>;

/**
 * @param signedIn The account that is signed in when the app starts (null: signed out).
 * @param before Runs after the restart, before the app's modules load: put AsyncStorage data from an older app
 *   version there (AsyncStorage's mock starts empty on every start).
 */
export async function startApp({ signedIn = 'alice', before }: { signedIn?: string | null; before?: (storage: typeof AsyncStorageModule) => Promise<void> } = {}) {
  jest.resetModules();
  if (before) await before(asyncStorage());

  const { useAccountStore } = require('@/stores/account-store') as typeof AccountStore;
  useAccountStore.setState({ userId: signedIn });
  const { hikeDb } = require('@/storage/hike-db') as typeof HikeDb;
  const { useRecordingStore, hikesReady } = require('@/stores/recording-store') as typeof RecordingStore;
  const { useSyncStore } = require('@/stores/sync-store') as typeof SyncStore;
  const { ApiError } = require('@/lib/api') as typeof Api;
  const { onlineManager, focusManager } = require('@tanstack/react-query') as typeof Query;
  // Upload calls; tests that need them mock '@/lib/api'.
  const api = (require('@/lib/api') as typeof Api).api as jest.MockedFunction<typeof Api.api>;
  await hikesReady;

  return {
    hikeDb,
    recording: () => useRecordingStore.getState(),
    useRecordingStore,
    sync: () => useSyncStore.getState(),
    useSyncStore,
    signIn: (userId: string | null) => useAccountStore.setState({ userId }),
    api,
    ApiError,
    onlineManager,
    focusManager,
  };
}

/** The app's AsyncStorage (its Jest mock, which exports itself rather than a default). */
export function asyncStorage(): typeof AsyncStorageModule {
  const storage = require('@react-native-async-storage/async-storage');
  return storage.default ?? storage;
}

/** GPS fixes one minute apart, starting at `start` (minutes after 08:00 UTC). */
export function fixes(count: number, start = 0) {
  return Array.from({ length: count }, (_, i) => ({
    latitude: 49.25 + (start + i) * 0.001,
    longitude: 19.98,
    elevation: 1000 + (start + i) * 5,
    timestampUtc: new Date(Date.UTC(2026, 6, 1, 8, start + i)).toISOString(),
  }));
}

/** Lets pending promise callbacks run. */
export const settle = () => new Promise((resolve) => setImmediate(resolve));
