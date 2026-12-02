import { fixes, startApp } from '../../test/app';
import { deleteDatabases, failures } from '../../test/expo-sqlite';

beforeEach(deleteDatabases);

const point = (segment: number, minute: number) => ({ ...fixes(1, minute)[0], segment });

test('keeps points in their segments, with empty segments where asked', async () => {
  const { hikeDb } = await startApp();
  hikeDb.create({ id: 'h1', ownerId: 'alice', status: 'recording' });
  hikeDb.appendPoints('h1', [point(0, 0), point(0, 1), point(2, 5)]);

  const segments = hikeDb.segments('h1', 4);
  expect(segments.map((s) => s.length)).toEqual([2, 0, 1, 0]);
  expect(segments[0][1]).toEqual(fixes(1, 1)[0]);
  expect(hikeDb.active()).toMatchObject({ id: 'h1', ownerId: 'alice', status: 'recording', pointCount: 3 });
});

test('lists finished hikes in the order they were saved', async () => {
  const { hikeDb } = await startApp();
  for (const id of ['b', 'a', 'c']) {
    hikeDb.create({ id, ownerId: 'alice', status: 'recording', guide: [{ latitude: 1, longitude: 2 }] });
    hikeDb.finish(id, `Hike ${id}`, null);
  }

  expect(hikeDb.pending().map((h) => h.id)).toEqual(['b', 'a', 'c']);
  expect(hikeDb.pending()[0]).toMatchObject({ status: 'pending', name: 'Hike b', guide: null, rejected: false, attempts: 0 });
  expect(hikeDb.active()).toBeNull();
});

test('records failed uploads', async () => {
  const { hikeDb } = await startApp();
  hikeDb.create({ id: 'h1', ownerId: 'alice', status: 'pending' });
  hikeDb.uploadFailed('h1', 'offline', false);
  hikeDb.uploadFailed('h1', 'Name is too long', true);

  expect(hikeDb.pending()[0]).toMatchObject({ attempts: 2, lastError: 'Name is too long', rejected: true });
});

test('removing a hike removes its points', async () => {
  const { hikeDb } = await startApp();
  hikeDb.create({ id: 'h1', ownerId: 'alice', status: 'pending' });
  hikeDb.appendPoints('h1', [point(0, 0), point(0, 1)]);
  hikeDb.remove('h1');

  hikeDb.create({ id: 'h1', ownerId: 'alice', status: 'pending' });
  expect(hikeDb.segments('h1')).toEqual([]);
});

test('an import stores all of a hike or none of it, and only once', async () => {
  const { hikeDb } = await startApp();
  const hike = { id: 'old', ownerId: null, status: 'pending' as const, name: 'Old hike' };

  failures.skip = 2; // the hike and its first point are written, then the disk is full
  failures.writes = 1;
  expect(() => hikeDb.import(hike, [point(0, 0), point(0, 1), point(0, 2)])).toThrow('disk is full');
  expect(hikeDb.pending()).toEqual([]);

  hikeDb.import(hike, [point(0, 0), point(0, 1), point(0, 2)]);
  hikeDb.import(hike, [point(0, 0)]);
  expect(hikeDb.pending()).toEqual([expect.objectContaining({ id: 'old', ownerId: null, pointCount: 3 })]);
});
