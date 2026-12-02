import type AsyncStorageModule from '@react-native-async-storage/async-storage';

import { asyncStorage, fixes, startApp } from '../../test/app';
import { deleteDatabases, failures } from '../../test/expo-sqlite';

beforeEach(deleteDatabases);

// What app versions before SQLite left in AsyncStorage (zustand persist entries).
const oldOutbox = {
  state: {
    pending: [
      { id: 'p1', name: 'Saturday', trailId: 't1', notes: 'Muddy', segments: [fixes(2), fixes(1, 5)], lastError: 'offline' },
      { id: 'p2', name: 'Sunday', trailId: null, routeId: 'r1', notes: null, segments: [fixes(3)], rejected: true },
    ],
  },
  version: 0,
};
const oldRecording = {
  state: { status: 'paused', activityId: 'rec', trailId: null, routeId: null, trailName: 'Ridge Loop', guide: null, startedAtUtc: '2026-07-01T08:00:00.000Z', segments: [fixes(2), []] },
  version: 0,
};

const keys = async (storage: typeof AsyncStorageModule) => [...(await storage.getAllKeys())].sort();

test('moves old hikes into the database, without an owner, and deletes the old entries', async () => {
  let storage!: typeof AsyncStorageModule;
  const app = await startApp({
    signedIn: null,
    before: async (s) => {
      storage = s;
      await s.setItem('activity-outbox', JSON.stringify(oldOutbox));
      await s.setItem('active-recording', JSON.stringify(oldRecording));
    },
  });

  expect(app.sync().pending).toEqual([
    expect.objectContaining({ id: 'p1', ownerId: null, name: 'Saturday', notes: 'Muddy', trailId: 't1', pointCount: 3, lastError: 'offline' }),
    expect.objectContaining({ id: 'p2', ownerId: null, routeId: 'r1', rejected: true }),
  ]);
  expect(app.hikeDb.segments('p1')).toEqual([fixes(2), fixes(1, 5)]);
  expect(app.recording()).toMatchObject({ status: 'paused', activityId: 'rec', ownerId: null, trailName: 'Ridge Loop', segments: [fixes(2), []] });
  expect(await keys(storage)).toEqual([]);
});

test('if the database fails, the old entries stay and the next start imports them', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  let app = await startApp({
    before: async (s) => {
      await s.setItem('activity-outbox', JSON.stringify(oldOutbox));
      failures.skip = 3; // p1 and two of its points are written, then the disk is full
      failures.writes = 1;
    },
  });
  expect(app.sync().pending).toEqual([]); // p1 was rolled back
  const left = JSON.parse((await asyncStorage().getItem('activity-outbox')) ?? 'null');
  expect(left).toEqual(oldOutbox);

  app = await startApp({ before: (s) => s.setItem('activity-outbox', JSON.stringify(left)) });
  expect(app.sync().pending.map((p) => [p.id, p.pointCount])).toEqual([
    ['p1', 3],
    ['p2', 3],
  ]);
});

test('an old recording becomes a finished hike if a new one has started since', async () => {
  let app = await startApp();
  app.recording().start();
  app.recording().addPoints(fixes(2, 30));
  const current = app.recording().activityId;

  app = await startApp({ before: (s) => s.setItem('active-recording', JSON.stringify(oldRecording)) });

  expect(app.recording()).toMatchObject({ status: 'recording', activityId: current });
  expect(app.sync().pending).toEqual([expect.objectContaining({ id: 'rec', status: 'pending', name: 'Ridge Loop', ownerId: null })]);
});
