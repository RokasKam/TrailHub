import { fixes, startApp } from '../../test/app';
import { deleteDatabases } from '../../test/expo-sqlite';

import type * as AccountChange from '@/auth/account-change';
import type * as GroupSharing from '@/location/group-sharing';
import type * as Tracking from '@/location/tracking';

jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn(async () => ({})) }));
jest.mock('@/location/tracking', () => ({ stopTracking: jest.fn(async () => undefined), requestBackgroundTracking: jest.fn() }));
jest.mock('@/location/group-sharing', () => ({
  ...jest.requireActual('@/location/group-sharing'),
  stopAllGroupSharing: jest.fn(async () => undefined),
}));

beforeEach(deleteDatabases);

async function start(signedIn: string | null) {
  const app = await startApp({ signedIn });
  return {
    ...app,
    ...(require('@/auth/account-change') as typeof AccountChange),
    sharing: (require('@/location/group-sharing') as typeof GroupSharing).useGroupSharingStore,
    stopAllGroupSharing: (require('@/location/group-sharing') as typeof GroupSharing).stopAllGroupSharing as jest.Mock,
    stopTracking: (require('@/location/tracking') as typeof Tracking).stopTracking as jest.Mock,
  };
}

test('when someone else signs in during a recording, it is saved for its owner and GPS stops', async () => {
  let app = await start('alice');
  app.recording().start({ trail: { id: 't1', name: 'Ridge Loop' } });
  app.recording().addPoints(fixes(3));
  const id = app.recording().activityId;

  app = await start(null); // Alice's session expired; the app restarts signed out
  await app.setAccount('bob');

  expect(app.recording().status).toBe('idle');
  expect(app.stopTracking).toHaveBeenCalled();
  expect(app.sync().pending).toEqual([expect.objectContaining({ id, ownerId: 'alice', name: 'Ridge Loop', pointCount: 3 })]);
  expect(app.api).not.toHaveBeenCalled(); // never uploaded to Bob's account
});

test('the same person signing in again keeps recording', async () => {
  let app = await start('alice');
  app.recording().start();
  app.recording().addPoints(fixes(2));

  app = await start(null);
  await app.setAccount('alice');

  expect(app.recording()).toMatchObject({ status: 'recording', ownerId: 'alice' });
  expect(app.stopTracking).not.toHaveBeenCalled();
});

test('a recording from an app version without owners becomes the signed-in person’s', async () => {
  let app = await start(null);
  app.hikeDb.import({ id: 'old', ownerId: null, status: 'recording' }, fixes(2).map((p) => ({ ...p, segment: 0 })));

  app = await start(null);
  await app.setAccount('alice');

  expect(app.recording()).toMatchObject({ status: 'recording', activityId: 'old', ownerId: 'alice' });
  expect(app.hikeDb.active()?.ownerId).toBe('alice');
});

test('live location sharing turned on by someone else stops; sharing without an owner is claimed', async () => {
  let app = await start(null);
  app.sharing.setState({ groupIds: ['g1'], ownerId: 'alice' });
  await app.setAccount('bob');
  expect(app.stopAllGroupSharing).toHaveBeenCalledWith({ notify: false });

  app = await start(null);
  app.sharing.setState({ groupIds: ['g1'], ownerId: null });
  await app.setAccount('bob');
  expect(app.stopAllGroupSharing).not.toHaveBeenCalled();
  expect(app.sharing.getState().ownerId).toBe('bob');
});

test('signing out saves the recording and stops sharing, telling the groups', async () => {
  const app = await start('alice');
  app.recording().start();
  app.recording().addPoints(fixes(2));
  const id = app.recording().activityId;

  await app.prepareSignOut();

  expect(app.recording().status).toBe('idle');
  // Still signed in at this point, so it uploads to Alice's account straight away.
  expect(app.api).toHaveBeenCalledWith(`/api/activities/${id}`, expect.objectContaining({ body: expect.objectContaining({ name: expect.stringMatching(/^Hike on /) }) }));
  expect(app.stopAllGroupSharing).toHaveBeenCalledWith({ notify: true });
});

test('the sign-out warning mentions what would stay on the phone', async () => {
  const app = await start('alice');
  expect(app.signOutWarning()).toBeNull();

  app.hikeDb.import({ id: 'b1', ownerId: 'bob', status: 'pending' }, []);
  app.sync().reload();
  expect(app.signOutWarning()).toBeNull(); // Bob's hike isn't Alice's concern

  app.hikeDb.import({ id: 'a1', ownerId: 'alice', status: 'pending' }, []);
  app.sync().reload();
  expect(app.signOutWarning()).toMatch(/haven’t uploaded/);

  app.recording().start();
  expect(app.signOutWarning()).toMatch(/recording will be finished/);
});
