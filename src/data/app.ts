// Ties the local copy, the login and syncing together for the screens.
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { createLibrary } from './library';
import type { Snapshot } from './library';
import { openLocalStore } from './local';
import { remote, supabase } from './supabase';
import { syncOnce } from './sync';

export const store = openLocalStore();
export const library = createLibrary(store);

export type SyncState = 'idle' | 'syncing' | 'offline' | 'signed-out' | 'error';

export interface Status {
  /** 'signed-out' means this device has no words on it and needs a login. */
  account: 'loading' | 'signed-out' | 'ready' | 'broken';
  email: string | null;
  sync: SyncState;
  syncError: string | null;
  lastSync: string | null;
  lastExport: string | null;
}

let status: Status = {
  account: 'loading', email: null, sync: 'idle', syncError: null, lastSync: null, lastExport: null,
};
const listeners = new Set<() => void>();
function update(change: Partial<Status>) {
  status = { ...status, ...change };
  listeners.forEach((listener) => listener());
}

export const useStatus = (): Status =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => status, () => status);
export const useLibrary = (): Snapshot =>
  useSyncExternalStore(library.subscribe, library.getSnapshot, library.getSnapshot);

interface Account {
  id: string;
  email: string;
}

let started = false;
export async function start() {
  if (started) return;
  started = true;
  try {
    const account = await store.getMeta<Account>('account');
    await library.load();
    update({
      account: account ? 'ready' : 'signed-out',
      email: account?.email ?? null,
      lastSync: (await store.getMeta<string>('lastSync')) ?? null,
      lastExport: (await store.getMeta<string>('lastExport')) ?? null,
    });
  } catch (error) {
    console.error(error);
    update({ account: 'broken' });
    return;
  }

  // Ask the browser not to clear this data when space runs low.
  if (typeof navigator !== 'undefined') void navigator.storage?.persist?.().catch(() => false);

  library.onChange(() => { announce(); scheduleSync(1500); });
  AppState.addEventListener('change', (state) => { if (state === 'active') scheduleSync(0); });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', () => scheduleSync(0));
    window.addEventListener('offline', () => update({ sync: 'offline' }));
  }
  setInterval(() => { if (AppState.currentState === 'active') scheduleSync(0); }, 60_000);

  supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
    // Only a refused login counts as signed out. Being offline does not.
    if (event === 'SIGNED_OUT' && status.account === 'ready') update({ sync: 'signed-out' });
    if (event === 'SIGNED_IN' && session && status.account === 'ready') scheduleSync(0);
  });
  scheduleSync(0);
}

// Two open tabs share the same local copy, so tell the other one to reload it.
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('vocab-trainer');
if (channel) {
  channel.onmessage = async (event) => {
    if (event.data === 'reset') window.location.reload();
    else if (!running) await library.load().catch(console.error);
    else reloadAfterSync = true;
  };
}
const announce = () => channel?.postMessage('changed');

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;
let reloadAfterSync = false;

function scheduleSync(delay: number) {
  if (status.account !== 'ready') return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = runSync().finally(() => {
    running = null;
    if (again) {
      again = false;
      scheduleSync(0);
    }
  });
  return running;
}

async function runSync() {
  if (status.account !== 'ready') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    update({ sync: 'offline' });
    return;
  }
  update({ sync: 'syncing', syncError: null });
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const account = await store.getMeta<Account>('account');
    if (!data.session) {
      update({ sync: 'signed-out' });
      return;
    }
    if (!account || data.session.user.id !== account.id) {
      update({ sync: 'signed-out' });
      return;
    }
    if (reloadAfterSync) {
      reloadAfterSync = false;
      await library.load();
    }
    const work = () => syncOnce(library, store, remote);
    // One tab at a time.
    if (typeof navigator !== 'undefined' && navigator.locks) {
      await navigator.locks.request('vocab-trainer-sync', work);
    } else {
      await work();
    }
    const lastSync = new Date().toISOString();
    await store.setMeta('lastSync', lastSync);
    update({ sync: 'idle', lastSync });
    announce();
  } catch (error) {
    if (isNetworkProblem(error)) {
      update({ sync: 'offline' });
    } else {
      console.error(error);
      update({ sync: 'error', syncError: messageOf(error) });
    }
  } finally {
    if (reloadAfterSync) {
      reloadAfterSync = false;
      await library.load().catch(console.error);
    }
  }
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    if (isNetworkProblem(error)) return "Couldn't reach the server. Check your connection, and that the Supabase project isn't paused.";
    if (error.code === 'invalid_credentials') return 'That email or password is not right.';
    return error.message;
  }
  const account: Account = { id: data.user.id, email: data.user.email ?? email.trim() };
  const previous = await store.getMeta<Account>('account');
  // Another account's words must never mix with this one's.
  if (previous && previous.id !== account.id) await eraseDevice();
  await store.setMeta('account', account);
  update({ account: 'ready', email: account.email, sync: 'syncing', syncError: null });
  await syncNow();
  return null;
}

/** Signs out and removes the words from this device. They stay online. */
export async function signOut() {
  // The login screen appears only once everything is gone, so the next
  // account can't sign in while this one's words are still being removed.
  update({ account: 'loading' });
  clearTimeout(timer);
  await running?.catch(() => undefined);
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  await eraseDevice();
  update({ account: 'signed-out', email: null, sync: 'idle', syncError: null, lastSync: null, lastExport: null });
  channel?.postMessage('reset');
}

const eraseListeners = new Set<() => void>();
export const onErase = (listener: () => void) => { eraseListeners.add(listener); };
async function eraseDevice() {
  eraseListeners.forEach((listener) => listener());
  await library.clear();
}

export async function markExported() {
  const lastExport = new Date().toISOString();
  await store.setMeta('lastExport', lastExport);
  update({ lastExport });
}

function messageOf(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === 'PGRST205' || code === '42P01') return 'The database setup has not been run in Supabase yet.';
  return message || 'Something went wrong while syncing.';
}

function isNetworkProblem(error: unknown): boolean {
  const { name, message, status: code } = (error ?? {}) as { name?: string; message?: string; status?: number };
  return (
    name === 'AuthRetryableFetchError' || code === 0 ||
    /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(message ?? '')
  );
}
