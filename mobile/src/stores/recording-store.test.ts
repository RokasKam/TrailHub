import { fixes, settle, startApp } from '../../test/app';
import { deleteDatabases, failures } from '../../test/expo-sqlite';

// Uploads after Finish fail as if offline; sync-store.test.ts covers uploading.
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: jest.fn(() => Promise.reject(new TypeError('Network request failed'))),
}));

beforeEach(deleteDatabases);
afterEach(() => jest.restoreAllMocks());

test('a recording belongs to the signed-in account and survives the app being killed', async () => {
  let app = await startApp({ signedIn: 'alice' });
  app.recording().start({ trail: { id: 'trail-1', name: 'Ridge Loop' } });
  app.recording().addPoints(fixes(3));
  const id = app.recording().activityId;

  app = await startApp({ signedIn: null }); // the OS restarts the app in the background, before anyone signs in
  expect(app.recording()).toMatchObject({ status: 'recording', activityId: id, ownerId: 'alice', trailId: 'trail-1', trailName: 'Ridge Loop' });
  expect(app.recording().segments).toEqual([fixes(3)]);

  app.recording().addPoints(fixes(2, 3));
  app = await startApp();
  expect(app.recording().segments).toEqual([fixes(5)]);
});

test('late, repeated and out-of-order GPS fixes are not stored twice', async () => {
  const app = await startApp();
  app.recording().start();
  const [a, b, c, d] = fixes(4);
  app.recording().addPoints([b, a]);
  app.recording().addPoints([a, b, d, c]);

  expect(app.recording().segments).toEqual([[a, b, c, d]]);
  expect(app.hikeDb.segments(app.recording().activityId!)).toEqual([[a, b, c, d]]);
});

test('pausing ignores fixes, and resuming starts a new segment that survives a restart', async () => {
  let app = await startApp();
  app.recording().start();
  app.recording().addPoints(fixes(2));
  app.recording().pause();
  app.recording().addPoints(fixes(2, 2));
  app.recording().resume();

  app = await startApp();
  expect(app.recording().status).toBe('recording');
  expect(app.recording().segments).toEqual([fixes(2), []]);

  app.recording().addPoints(fixes(1, 10));
  app.recording().pause();
  app = await startApp();
  expect(app.recording().status).toBe('paused');
  expect(app.recording().segments).toEqual([fixes(2), fixes(1, 10)]);
});

test('Finish hands the hike to the upload queue', async () => {
  let app = await startApp();
  app.recording().start();
  app.recording().addPoints(fixes(3));
  const id = app.recording().finish('Morning hike', 'Windy');
  await settle();

  expect(app.recording().status).toBe('idle');
  expect(app.sync().pending).toEqual([expect.objectContaining({ id, ownerId: 'alice', name: 'Morning hike', notes: 'Windy', pointCount: 3 })]);

  app = await startApp();
  expect(app.recording().status).toBe('idle');
  expect(app.sync().pending.map((p) => p.id)).toEqual([id]);
});

test('a hike with fewer than two fixes is discarded on Finish', async () => {
  const app = await startApp();
  app.recording().start();
  app.recording().addPoints(fixes(1));

  expect(app.recording().finish('Too short')).toBeNull();
  expect(app.recording().status).toBe('idle');
  expect(app.hikeDb.active()).toBeNull();
  expect(app.sync().pending).toEqual([]);
});

test('fixes the database refuses are kept and stored with the next ones', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  let app = await startApp();
  app.recording().start();
  failures.writes = 1;
  app.recording().addPoints(fixes(2));
  expect(app.recording().segments).toEqual([fixes(2)]); // still on screen
  expect(app.hikeDb.segments(app.recording().activityId!)).toEqual([]); // not stored yet

  app.recording().addPoints(fixes(1, 2));
  app = await startApp();
  expect(app.recording().segments).toEqual([fixes(3)]);
});

test('Finish fails, and keeps the recording, while fixes still can’t be stored', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  let app = await startApp();
  app.recording().start();
  app.recording().addPoints(fixes(2));
  failures.writes = 2;
  app.recording().addPoints(fixes(1, 2));

  expect(() => app.recording().finish('Hike')).toThrow('disk is full');
  expect(app.recording().status).toBe('recording');

  app = await startApp();
  expect(app.recording()).toMatchObject({ status: 'recording', segments: [fixes(2)] });
});

test('Discard deletes the recording', async () => {
  let app = await startApp();
  app.recording().start();
  app.recording().addPoints(fixes(3));
  app.recording().discard();

  app = await startApp();
  expect(app.recording().status).toBe('idle');
  expect(app.sync().pending).toEqual([]);
});
