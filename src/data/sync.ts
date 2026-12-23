// Sends this device's changes to the online database, then fetches what other
// devices changed. Safe to interrupt at any point: the next run carries on.
import type { Card, Deck, Review } from '../lib/types';
import type { Library } from './library';
import { TABLES } from './local';
import type { LocalStore, Rows, Table } from './local';

export interface Cursor {
  synced_at: string;
  id: string;
}

export interface Remote {
  push<T extends Table>(table: T, rows: Rows[T][]): Promise<void>;
  /** Rows after the cursor, ordered by synced_at and then id. */
  pull<T extends Table>(table: T, after: Cursor | null, limit: number): Promise<(Rows[T] & { synced_at: string })[]>;
}

const PUSH_SIZE = 200;
const PULL_SIZE = 500;
/** Looks back a little each time, in case two devices saved at the same moment. */
const OVERLAP_MS = 60_000;

export async function syncOnce(library: Library, store: LocalStore, remote: Remote): Promise<void> {
  const dirty = library.dirtyRows();
  for (const table of TABLES) {
    const rows = dirty[table];
    for (let i = 0; i < rows.length; i += PUSH_SIZE) {
      const batch = rows.slice(i, i + PUSH_SIZE);
      await remote.push(table, batch.map(({ dirty: _dirty, ...row }) => row) as never);
      await library.markSynced({ [table]: batch });
    }
  }

  for (const table of TABLES) {
    const key = `cursor:${table}`;
    const saved = await store.getMeta<string>(key);
    let after: Cursor | null = saved
      ? { synced_at: new Date(Date.parse(saved) - OVERLAP_MS).toISOString(), id: '00000000-0000-0000-0000-000000000000' }
      : null;
    let newest = saved ?? '';
    for (;;) {
      const page = await remote.pull(table, after, PULL_SIZE);
      if (page.length) {
        await library.receive({ [table]: page.map((row) => fromRemote(table, row)) });
        const last = page[page.length - 1]!;
        after = { synced_at: last.synced_at, id: last.id };
        // Saved only after the rows are, so an interruption repeats work instead of skipping it.
        if (!newest || Date.parse(last.synced_at) >= Date.parse(newest)) {
          newest = last.synced_at;
          await store.setMeta(key, newest);
        }
      }
      if (page.length < PULL_SIZE) break;
    }
  }
}

const iso = (value: string) => new Date(value).toISOString();

/** Postgres writes times differently, and edits are compared as text. */
function fromRemote(table: Table, row: Rows[Table] & { synced_at: string }): Deck | Card | Review {
  const { synced_at: _synced, user_id: _user, ...rest } = row as Rows[Table] & { synced_at: string; user_id?: string };
  if (table === 'reviews') {
    const review = rest as Review;
    return { ...review, reviewed_at: iso(review.reviewed_at) };
  }
  const item = rest as Deck | Card;
  return { ...item, created_at: iso(item.created_at), updated_at: iso(item.updated_at) };
}
