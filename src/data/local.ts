// The copy of everything kept on this device. Web browsers use IndexedDB; a
// native app would provide another LocalStore, for example with expo-sqlite.
import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { Card, Deck, Review } from '../lib/types';

export const TABLES = ['decks', 'cards', 'reviews'] as const;
export type Table = (typeof TABLES)[number];

export interface Rows {
  decks: Deck;
  cards: Card;
  reviews: Review;
}

/** `dirty` marks a row that hasn't reached the online database yet. */
export type Local<T> = T & { dirty: boolean };
export type LocalRows = { [T in Table]?: Local<Rows[T]>[] };
export type AllRows = { [T in Table]: Local<Rows[T]>[] };

export interface LocalStore {
  readAll(): Promise<AllRows>;
  /** Saves all rows, or none if something fails. */
  write(rows: LocalRows): Promise<void>;
  getMeta<T>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
  /** Erases this device's copy. */
  clear(): Promise<void>;
}

interface Schema extends DBSchema {
  decks: { key: string; value: Local<Deck> };
  cards: { key: string; value: Local<Card> };
  reviews: { key: string; value: Local<Review> };
  meta: { key: string; value: unknown };
}

export function openLocalStore(name = 'vocab-trainer'): LocalStore {
  let connection: Promise<IDBPDatabase<Schema>> | null = null;
  const db = () => {
    connection ??= openDB<Schema>(name, 1, {
      upgrade(database) {
        for (const table of TABLES) database.createObjectStore(table, { keyPath: 'id' });
        database.createObjectStore('meta');
      },
      // iOS can close the connection while the app is in the background.
      terminated: () => { connection = null; },
      blocking: (_current, _blocked, event) => {
        (event.target as IDBDatabase).close();
        connection = null;
      },
    }).catch((error) => {
      connection = null;
      throw error;
    });
    return connection;
  };

  return {
    async readAll() {
      const tx = (await db()).transaction(TABLES, 'readonly');
      const [decks, cards, reviews] = await Promise.all([
        tx.objectStore('decks').getAll(),
        tx.objectStore('cards').getAll(),
        tx.objectStore('reviews').getAll(),
      ]);
      return { decks, cards, reviews };
    },
    async write(rows) {
      const tx = (await db()).transaction(TABLES, 'readwrite');
      const puts = TABLES.flatMap((table) =>
        (rows[table] ?? []).map((row) => tx.objectStore(table).put(row as never)),
      );
      await Promise.all([...puts, tx.done]);
    },
    async getMeta<T>(key: string) {
      return (await (await db()).get('meta', key)) as T | undefined;
    },
    async setMeta(key, value) {
      await (await db()).put('meta', value, key);
    },
    async clear() {
      const tx = (await db()).transaction([...TABLES, 'meta'], 'readwrite');
      await Promise.all([...TABLES.map((t) => tx.objectStore(t).clear()), tx.objectStore('meta').clear(), tx.done]);
    },
  };
}
