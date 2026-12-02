import { type App, fixes, settle, startApp } from '../../test/app';
import { deleteDatabases } from '../../test/expo-sqlite';

jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

beforeEach(deleteDatabases);

/** A finished hike of `ownerId` waiting to upload (null: saved by an app version that didn't record owners). */
function waiting(app: App, id: string, ownerId: string | null) {
  app.hikeDb.import({ id, ownerId, status: 'pending', name: `Hike ${id}`, segment: 1 }, [
    ...fixes(2).map((p) => ({ ...p, segment: 0 })),
    ...fixes(1, 5).map((p) => ({ ...p, segment: 1 })),
  ]);
  app.sync().reload();
}

const uploaded = (app: App) => app.api.mock.calls.map(([path]) => path);

test('uploads the signed-in account’s hikes only, with their tracks', async () => {
  const app = await startApp({ signedIn: 'alice' });
  app.api.mockResolvedValue({});
  waiting(app, 'a1', 'alice');
  waiting(app, 'b1', 'bob');
  waiting(app, 'x1', null);

  await app.sync().flush();

  expect(uploaded(app)).toEqual(['/api/activities/a1']);
  expect(app.api).toHaveBeenCalledWith('/api/activities/a1', {
    method: 'PUT',
    body: { name: 'Hike a1', trailId: null, routeId: null, notes: null, segments: [fixes(2), fixes(1, 5)] },
  });
  expect(app.sync().pending.map((p) => p.id)).toEqual(['b1', 'x1']);
});

test('another account’s hikes upload once that account signs in', async () => {
  const app = await startApp({ signedIn: 'alice' });
  app.api.mockResolvedValue({});
  waiting(app, 'b1', 'bob');
  await app.sync().flush();
  expect(app.api).not.toHaveBeenCalled();

  app.signIn('bob');
  await app.sync().flush();
  expect(uploaded(app)).toEqual(['/api/activities/b1']);
});

test('a hike without an owner uploads only after someone claims it', async () => {
  const app = await startApp({ signedIn: 'alice' });
  app.api.mockResolvedValue({});
  waiting(app, 'x1', null);

  app.sync().claim('x1');
  await settle();

  expect(uploaded(app)).toEqual(['/api/activities/x1']);
  expect(app.sync().pending).toEqual([]);
});

test('a server or network failure stops the run and keeps the order for the next try', async () => {
  const app = await startApp();
  waiting(app, 'a1', 'alice');
  waiting(app, 'a2', 'alice');
  app.api.mockRejectedValueOnce(new app.ApiError(503, { title: 'Service Unavailable' }));

  await app.sync().flush();
  expect(uploaded(app)).toEqual(['/api/activities/a1']);
  expect(app.sync().pending.map((p) => [p.id, p.attempts, p.rejected])).toEqual([
    ['a1', 1, false],
    ['a2', 0, false],
  ]);

  app.api.mockRejectedValueOnce(new TypeError('Network request failed'));
  await app.sync().flush();
  expect(app.sync().pending[0]).toMatchObject({ id: 'a1', attempts: 2, lastError: expect.stringContaining("Can't reach") });

  app.api.mockResolvedValue({});
  await app.sync().flush();
  expect(uploaded(app).slice(2)).toEqual(['/api/activities/a1', '/api/activities/a2']);
  expect(app.sync().pending).toEqual([]);
});

test('a hike the server refuses waits for the user, and the rest still upload', async () => {
  const app = await startApp();
  waiting(app, 'a1', 'alice');
  waiting(app, 'a2', 'alice');
  app.api.mockRejectedValueOnce(new app.ApiError(400, { detail: 'Name is too long' })).mockResolvedValue({});

  await app.sync().flush();
  expect(app.sync().pending).toEqual([expect.objectContaining({ id: 'a1', rejected: true, lastError: 'Name is too long' })]);

  await app.sync().flush();
  expect(uploaded(app)).toEqual(['/api/activities/a1', '/api/activities/a2']); // not retried
});

test('an expired sign-in (401) is retried later, not treated as refused', async () => {
  const app = await startApp();
  waiting(app, 'a1', 'alice');
  app.api.mockRejectedValueOnce(new app.ApiError(401, { title: 'Unauthorized' }));

  await app.sync().flush();
  expect(app.sync().pending[0]).toMatchObject({ rejected: false, attempts: 1 });
});

test('stops when the account changes during the run', async () => {
  const app = await startApp({ signedIn: 'alice' });
  waiting(app, 'a1', 'alice');
  waiting(app, 'a2', 'alice');
  app.api.mockImplementation(async () => {
    app.signIn('bob'); // alice signs out while her first hike uploads
    return {};
  });

  await app.sync().flush();
  expect(uploaded(app)).toEqual(['/api/activities/a1']);
  expect(app.sync().pending.map((p) => p.id)).toEqual(['a2']);
});

test('does nothing offline or signed out', async () => {
  const app = await startApp({ signedIn: null });
  waiting(app, 'a1', 'alice');
  await app.sync().flush();

  app.signIn('alice');
  app.onlineManager.setOnline(false);
  await app.sync().flush();

  expect(app.api).not.toHaveBeenCalled();
});

test('retries when the connection comes back and when the app returns to the foreground', async () => {
  const app = await startApp();
  app.api.mockRejectedValue(new TypeError('Network request failed'));
  app.onlineManager.setOnline(false);
  waiting(app, 'a1', 'alice');

  app.onlineManager.setOnline(true);
  await settle();
  expect(app.api).toHaveBeenCalledTimes(1);

  app.focusManager.setFocused(false);
  app.api.mockResolvedValue({});
  app.focusManager.setFocused(true);
  await settle();
  expect(app.api).toHaveBeenCalledTimes(2);
  expect(app.sync().pending).toEqual([]);
});
