import { router } from 'expo-router';
import { syncNow, useLibrary, useStatus } from '../data/app';
import { ago } from '../lib/format';
import { Button, Panel, T } from './kit';

/** One line about syncing, and a button only when something needs doing. */
export function SyncNote() {
  const status = useStatus();
  const { unsynced } = useLibrary();
  const waiting = unsynced === 1 ? '1 change is waiting to sync.' : `${unsynced} changes are waiting to sync.`;
  if (status.sync === 'signed-out') {
    return (
      <Panel tone="close">
        <T>You've been signed out, so this device isn't syncing. Your words are still here.</T>
        <Button kind="soft" label="Sign in again" onPress={() => router.push('/sign-in')} />
      </Panel>
    );
  }
  if (status.sync === 'error') {
    return (
      <Panel tone="wrong">
        <T>{`Syncing didn't work. ${status.syncError ?? ''}`}</T>
        <Button kind="soft" label="Try again" onPress={() => void syncNow()} />
      </Panel>
    );
  }
  const text =
    status.sync === 'syncing' ? 'Syncing…'
    : status.sync === 'offline' ? `Can't reach the server. ${unsynced ? waiting : 'You can keep practising.'}`
    : unsynced ? waiting
    : status.lastSync ? `Synced ${ago(status.lastSync)}` : '';
  return text ? <T small muted live>{text}</T> : null;
}
