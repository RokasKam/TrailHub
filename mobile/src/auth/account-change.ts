import { stopAllGroupSharing, useGroupSharingStore } from '@/location/group-sharing';
import { stopTracking } from '@/location/tracking';
import { currentUserId, useAccountStore } from '@/stores/account-store';
import { hikesReady, useRecordingStore } from '@/stores/recording-store';
import { useSyncStore } from '@/stores/sync-store';

/** Stores the recording in progress as a finished hike of its owner, so nobody else carries on with it. */
function setRecordingAside() {
  const { status, trailName, startedAtUtc, finish } = useRecordingStore.getState();
  if (status === 'idle') return;
  finish(trailName ?? `Hike on ${new Date(startedAtUtc ?? Date.now()).toLocaleDateString()}`);
  void stopTracking().catch(() => undefined);
}

/**
 * Tells everything outside React who is signed in. If it isn't the person who was recording or sharing their
 * location on this phone (e.g. their session expired and someone else signed in), that stops here.
 */
export async function setAccount(userId: string | null) {
  useAccountStore.setState({ userId });
  if (!userId) return;

  await hikesReady;
  if (!useGroupSharingStore.persist.hasHydrated()) await useGroupSharingStore.persist.rehydrate();
  if (currentUserId() !== userId) return;

  const recording = useRecordingStore.getState();
  recording.claim(userId);
  if (useRecordingStore.getState().status !== 'idle' && useRecordingStore.getState().ownerId !== userId) setRecordingAside();

  const sharing = useGroupSharingStore.getState();
  if (sharing.groupIds.length > 0) {
    if (!sharing.ownerId) useGroupSharingStore.setState({ ownerId: userId });
    else if (sharing.ownerId !== userId) await stopAllGroupSharing({ notify: false });
  }

  void useSyncStore.getState().flush();
}

/** Call first when signing out, while requests can still authenticate. */
export async function prepareSignOut() {
  await hikesReady;
  setRecordingAside();
  await stopAllGroupSharing({ notify: true });
}

/** What signing out would leave on this phone, worded for the confirmation; null when there is nothing to mention. */
export function signOutWarning(): string | null {
  const recording = useRecordingStore.getState().status !== 'idle';
  const waiting = useSyncStore.getState().pending.some((p) => p.ownerId === currentUserId());
  if (recording) return 'Your recording will be finished and saved on this phone. If it can’t upload now, it uploads the next time you sign in here.';
  return waiting ? 'You have hikes that haven’t uploaded yet. They stay on this phone and upload the next time you sign in here.' : null;
}
