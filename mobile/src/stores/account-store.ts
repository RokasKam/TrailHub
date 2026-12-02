import { create } from 'zustand';

/**
 * Who is signed in, for code outside React (recording, uploads, background tasks). Null while signed out or still
 * loading, also when the OS starts the app in the background only to deliver locations.
 */
export const useAccountStore = create<{ userId: string | null }>(() => ({ userId: null }));

export const currentUserId = () => useAccountStore.getState().userId;
