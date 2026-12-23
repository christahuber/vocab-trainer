import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLibrary } from '../src/data/library';
import { openLocalStore } from '../src/data/local';
import type { Table } from '../src/data/local';
import { syncOnce } from '../src/data/sync';
import type { Remote } from '../src/data/sync';
import { emptyContent } from '../src/lib/types';

type Row = Record<string, any>;
let ticks = 0;

/** Follows the rules in supabase/setup.sql: later edit wins, answers only added. */
class FakeServer implements Remote {
  tables: Record<Table, Map<string, Row>> = { decks: new Map(), cards: new Map(), reviews: new Map() };
  fail = false;
  async push(table: Table, rows: any[]) {
    if (this.fail) throw new TypeError('Failed to fetch');
    for (const row of rows) {
      const old = this.tables[table].get(row.id);
      if (old && (table === 'reviews' || Date.parse(row.updated_at) < Date.parse(old.updated_at))) continue;
      if (table === 'cards') expect(this.tables.decks.has(row.deck_id)).toBe(true);
      if (table === 'reviews') expect(this.tables.cards.has(row.card_id)).toBe(true);
      const at = new Date(Date.UTC(2026, 5, 1) + ++ticks).toISOString().replace('Z', '+00:00');
      const stored = { ...row, user_id: 'me', synced_at: at };
      if (row.updated_at) stored.updated_at = row.updated_at.replace('Z', '+00:00');
      this.tables[table].set(row.id, stored);
    }
  }
  async pull(table: Table, after: any, limit: number): Promise<any[]> {
    if (this.fail) throw new TypeError('Failed to fetch');
    const key = (r: Row) => `${new Date(r.synced_at).toISOString()} ${r.id}`;
    return [...this.tables[table].values()]
      .filter((r) => !after || key(r) > key(after))
      .sort((a, b) => (key(a) < key(b) ? -1 : 1))
      .slice(0, limit);
  }
}

let server: FakeServer;
let names = 0;
let now = Date.UTC(2026, 0, 1, 9);
const clock = () => new Date((now += 1000));
function device() {
  const store = openLocalStore(`device-${++names}`);
  const library = createLibrary(store, clock);
  return { store, library, sync: () => syncOnce(library, store, server), see: () => library.getSnapshot() };
}
const word = (italian: string, english = 'x') => ({ ...emptyContent(), italian, english });

beforeEach(() => { server = new FakeServer(); });

describe('sync between two devices', () => {
  it('shares decks, cards and progress', async () => {
    const [phone, mac] = [device(), device()];
    const deck = await phone.library.addDeck('Base');
    await phone.library.addCards(deck, [word('il cane'), word('la casa')]);
    await phone.library.addReview(phone.see().cards[0]!.id, 'it-en', true);
    expect(phone.see().unsynced).toBe(4);
    await phone.sync();
    expect(phone.see().unsynced).toBe(0);
    await mac.sync();
    expect(mac.see().cards).toHaveLength(2);
    expect([...mac.see().schedules]).toEqual([...phone.see().schedules]);
  });

  it('keeps the later edit, whichever device syncs first', async () => {
    for (const lateFirst of [true, false]) {
      server = new FakeServer();
      const [phone, mac] = [device(), device()];
      const deck = await phone.library.addDeck('Base');
      await phone.library.addCards(deck, [word('cane')]);
      await phone.sync();
      await mac.sync();
      const id = phone.see().cards[0]!.id;
      await phone.library.updateCard(id, word('cane', 'earlier'));
      await mac.library.updateCard(id, word('cane', 'later'));
      const order = lateFirst ? [mac, phone] : [phone, mac];
      for (const d of [...order, ...order]) await d.sync();
      expect(phone.see().cards[0]!.english).toBe('later');
      expect(mac.see().cards[0]!.english).toBe('later');
    }
  });

  it('combines practice done offline on both', async () => {
    const [phone, mac] = [device(), device()];
    const deck = await phone.library.addDeck('Base');
    await phone.library.addCards(deck, [word('cane')]);
    await phone.sync();
    await mac.sync();
    const id = phone.see().cards[0]!.id;
    await phone.library.addReview(id, 'it-en', false);
    await mac.library.addReview(id, 'en-it', true);
    for (const d of [phone, mac, phone]) await d.sync();
    expect(phone.library.raw().reviews).toHaveLength(2);
    expect(phone.see().schedules.get(id)).toEqual(mac.see().schedules.get(id));
    expect(phone.see().schedules.get(id)!.streak).toBe(0); // the first answer that day was wrong
  });

  it('passes deletions on, and restores a device that lost its data', async () => {
    const [phone, mac] = [device(), device()];
    const deck = await phone.library.addDeck('Base');
    await phone.library.addCards(deck, [word('cane'), word('gatto')]);
    await phone.sync();
    await mac.sync();
    await mac.library.deleteCard(mac.see().cards.find((c) => c.italian === 'gatto')!.id);
    await mac.sync();
    await phone.sync();
    expect(phone.see().cards.map((c) => c.italian)).toEqual(['cane']);
    await phone.library.clear();
    expect(phone.see().cards).toEqual([]);
    await phone.sync();
    expect(phone.see().cards.map((c) => c.italian)).toEqual(['cane']);
  });

  it('keeps changes through a failed sync and an app restart', async () => {
    const phone = device();
    const deck = await phone.library.addDeck('Base');
    server.fail = true;
    await expect(phone.sync()).rejects.toThrow();
    const restarted = createLibrary(phone.store, clock);
    await restarted.load();
    expect(restarted.getSnapshot()).toMatchObject({ unsynced: 1 });
    server.fail = false;
    await syncOnce(restarted, phone.store, server);
    expect(server.tables.decks.has(deck)).toBe(true);
  });

  it('does not lose an edit made while syncing', async () => {
    const phone = device();
    const deck = await phone.library.addDeck('Base');
    const push = server.push.bind(server);
    server.push = async (table, rows) => {
      await push(table, rows);
      if (table === 'decks' && rows[0].name === 'Base') await phone.library.renameDeck(deck, 'Renamed');
    };
    await phone.sync();
    expect(phone.see().decks[0]!.name).toBe('Renamed');
    expect(phone.see().unsynced).toBe(1);
    await phone.sync();
    expect(server.tables.decks.get(deck)!.name).toBe('Renamed');
  });

  it('fetches large libraries page by page', async () => {
    const [phone, mac] = [device(), device()];
    const deck = await phone.library.addDeck('Base');
    await phone.library.addCards(deck, Array.from({ length: 1201 }, (_, i) => word(`parola ${i}`)));
    await phone.sync();
    await mac.sync();
    expect(mac.see().cards).toHaveLength(1201);
  });

  it('still wins with an edit when the clock runs behind', async () => {
    const phone = device();
    const deck = await phone.library.addDeck('Base');
    const before = phone.see().decks[0]!.updated_at;
    now -= 3600_000;
    await phone.library.renameDeck(deck, 'Later');
    expect(phone.see().decks[0]!.updated_at > before).toBe(true);
  });
});
