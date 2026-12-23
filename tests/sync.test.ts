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
  it('shares cards and progress', async () => {
    const [phone, mac] = [device(), device()];
    await phone.library.addCards([word('il cane'), word('la casa')]);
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
      await phone.library.addCards([word('cane')]);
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
    await phone.library.addCards([word('cane')]);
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
    await phone.library.addCards([word('cane'), word('gatto')]);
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
    await phone.library.addCards([word('cane')]);
    const id = phone.see().cards[0]!.id;
    server.fail = true;
    await expect(phone.sync()).rejects.toThrow();
    const restarted = createLibrary(phone.store, clock);
    await restarted.load();
    expect(restarted.getSnapshot()).toMatchObject({ unsynced: 2 });
    server.fail = false;
    await syncOnce(restarted, phone.store, server);
    expect(server.tables.cards.has(id)).toBe(true);
  });

  it('does not lose an edit made while syncing', async () => {
    const phone = device();
    await phone.library.addCards([word('cane', 'dog')]);
    const id = phone.see().cards[0]!.id;
    const push = server.push.bind(server);
    server.push = async (table, rows) => {
      await push(table, rows);
      if (table === 'cards' && rows[0].english === 'dog') await phone.library.updateCard(id, word('cane', 'the dog'));
    };
    await phone.sync();
    expect(phone.see().cards[0]!.english).toBe('the dog');
    expect(phone.see().unsynced).toBe(1);
    await phone.sync();
    expect(server.tables.cards.get(id)!.english).toBe('the dog');
  });

  it('fetches large libraries page by page', async () => {
    const [phone, mac] = [device(), device()];
    await phone.library.addCards(Array.from({ length: 1201 }, (_, i) => word(`parola ${i}`)));
    await phone.sync();
    await mac.sync();
    expect(mac.see().cards).toHaveLength(1201);
  });

  it('still wins with an edit when the clock runs behind', async () => {
    const phone = device();
    await phone.library.addCards([word('cane')]);
    const { id, updated_at: before } = phone.see().cards[0]!;
    now -= 3600_000;
    await phone.library.updateCard(id, word('cane', 'later'));
    expect(phone.see().cards[0]!.updated_at > before).toBe(true);
  });

  it('shows words from every deck in one list and adds new ones to the oldest', async () => {
    const phone = device();
    const deck = (n: number) => ({
      id: `00000000-0000-4000-8000-00000000000${n}`, name: `Deck ${n}`,
      created_at: `2025-01-0${n}T00:00:00.000Z`, updated_at: `2025-01-0${n}T00:00:00.000Z`, deleted: false,
    });
    const card = (n: number) => ({ ...deck(n + 4), ...word(`parola ${n}`), deck_id: deck(n).id });
    await phone.library.importRows({ decks: [deck(2), deck(1)], cards: [card(1), card(2)], reviews: [] });
    await phone.library.addCards([word('nuova')]);
    expect(phone.see().cards.map((c) => c.italian)).toEqual(['nuova', 'parola 2', 'parola 1']);
    expect(phone.see().cards[0]!.deck_id).toBe(deck(1).id);
    expect(phone.library.raw().decks).toHaveLength(2);
  });

  it('adds memory aids without touching progress or newer edits', async () => {
    const [phone, mac] = [device(), device()];
    await phone.library.addCards([word('cane'), word('gatto'), word('casa')]);
    const id = (italian: string) => phone.see().cards.find((c) => c.italian === italian)!.id;
    await phone.library.addReview(id('cane'), 'it-en', true);
    const before = phone.see().schedules.get(id('cane'));
    await phone.library.updateCard(id('casa'), { ...word('casa'), mnemonic: 'mine' });
    await phone.library.addMnemonics(['cane', 'gatto', 'casa'].map((w) => ({ id: id(w), mnemonic: w === 'gatto' ? '' : 'French: chien' })));
    await phone.sync();
    await mac.sync();
    const aids = Object.fromEntries(mac.see().cards.map((c) => [c.italian, c.mnemonic]));
    expect(aids).toEqual({ cane: 'French: chien', gatto: '', casa: 'mine' });
    expect(mac.see().schedules.get(id('cane'))).toEqual(before);
  });
});
