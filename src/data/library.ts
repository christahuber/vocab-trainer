// Keeps every deck, card and answer in memory for the screens, and saves each
// change to this device before showing it.
import { cleanContent } from '../lib/content';
import { localDay, NEW_CARD, scheduleFor } from '../lib/schedule';
import type { CardSchedule } from '../lib/schedule';
import type { Library as LibraryData } from '../lib/transfer';
import type { Card, CardContent, Deck, Direction, Review } from '../lib/types';
import type { Local, LocalRows, LocalStore } from './local';

export interface Snapshot {
  ready: boolean;
  /** Decks and cards that aren't deleted, in display order. */
  decks: Deck[];
  cards: Card[];
  cardsByDeck: ReadonlyMap<string, Card[]>;
  schedules: ReadonlyMap<string, CardSchedule>;
  /** Changes that haven't reached the online database yet. */
  unsynced: number;
}

const EMPTY: Snapshot = {
  ready: false, decks: [], cards: [], cardsByDeck: new Map(), schedules: new Map(), unsynced: 0,
};

export function createLibrary(store: LocalStore, clock: () => Date = () => new Date()) {
  const decks = new Map<string, Local<Deck>>();
  const cards = new Map<string, Local<Card>>();
  const reviews = new Map<string, Local<Review>>();
  let snapshot = EMPTY;
  const listeners = new Set<() => void>();
  const changeListeners = new Set<() => void>();

  function publish() {
    const byCard = new Map<string, Review[]>();
    for (const review of reviews.values()) {
      const list = byCard.get(review.card_id);
      if (list) list.push(review);
      else byCard.set(review.card_id, [review]);
    }
    const liveDecks = [...decks.values()].filter((d) => !d.deleted).sort((a, b) => a.name.localeCompare(b.name));
    const liveDeckIds = new Set(liveDecks.map((d) => d.id));
    const liveCards = [...cards.values()]
      .filter((c) => !c.deleted && liveDeckIds.has(c.deck_id))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.italian.localeCompare(b.italian)));
    const cardsByDeck = new Map<string, Card[]>(liveDecks.map((d) => [d.id, []]));
    for (const card of liveCards) cardsByDeck.get(card.deck_id)!.push(card);
    let unsynced = 0;
    for (const map of [decks, cards, reviews]) for (const row of map.values()) if (row.dirty) unsynced++;
    snapshot = {
      ready: true,
      decks: liveDecks,
      cards: liveCards,
      cardsByDeck,
      schedules: new Map(liveCards.map((c) => [c.id, byCard.has(c.id) ? scheduleFor(byCard.get(c.id)!) : NEW_CARD])),
      unsynced,
    };
    listeners.forEach((listener) => listener());
  }

  function remember(rows: LocalRows) {
    rows.decks?.forEach((row) => decks.set(row.id, row));
    rows.cards?.forEach((row) => cards.set(row.id, row));
    rows.reviews?.forEach((row) => reviews.set(row.id, row));
  }

  async function save(rows: LocalRows) {
    await store.write(rows);
    remember(rows);
    publish();
  }

  async function change(rows: LocalRows) {
    await save(rows);
    changeListeners.forEach((listener) => listener());
  }

  /** Always later than the version being replaced, even if the clock is off. */
  function stamp(previous?: string): string {
    const now = clock().getTime();
    return new Date(previous ? Math.max(now, Date.parse(previous) + 1) : now).toISOString();
  }

  const createRow = () => {
    const now = stamp();
    return { id: newId(), created_at: now, updated_at: now, deleted: false, dirty: true };
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Called after a change made on this device, not after a sync. */
    onChange(listener: () => void) {
      changeListeners.add(listener);
      return () => { changeListeners.delete(listener); };
    },
    getSnapshot: () => snapshot,
    raw: (): LibraryData => ({ decks: [...decks.values()], cards: [...cards.values()], reviews: [...reviews.values()] }),

    async load() {
      const rows = await store.readAll();
      decks.clear();
      cards.clear();
      reviews.clear();
      remember(rows);
      publish();
    },
    async clear() {
      await store.clear();
      decks.clear();
      cards.clear();
      reviews.clear();
      publish();
    },

    async addDeck(name: string): Promise<string> {
      const deck = { ...createRow(), name: name.trim() };
      await change({ decks: [deck] });
      return deck.id;
    },
    async renameDeck(id: string, name: string) {
      const deck = decks.get(id);
      if (deck) await change({ decks: [{ ...deck, name: name.trim(), updated_at: stamp(deck.updated_at), dirty: true }] });
    },
    async deleteDeck(id: string) {
      const deck = decks.get(id);
      if (!deck) return;
      const inside = [...cards.values()].filter((c) => c.deck_id === id && !c.deleted);
      await change({
        decks: [{ ...deck, deleted: true, updated_at: stamp(deck.updated_at), dirty: true }],
        cards: inside.map((c) => ({ ...c, deleted: true, updated_at: stamp(c.updated_at), dirty: true })),
      });
    },

    async addCards(deckId: string, contents: CardContent[]) {
      await change({ cards: contents.map((content) => ({ ...cleanContent(content), ...createRow(), deck_id: deckId })) });
    },
    async updateCard(id: string, content: CardContent, deckId?: string) {
      const card = cards.get(id);
      if (!card) return;
      await change({
        cards: [{ ...card, ...cleanContent(content), deck_id: deckId ?? card.deck_id, updated_at: stamp(card.updated_at), dirty: true }],
      });
    },
    async deleteCard(id: string) {
      const card = cards.get(id);
      if (card) await change({ cards: [{ ...card, deleted: true, updated_at: stamp(card.updated_at), dirty: true }] });
    },

    async addReview(cardId: string, direction: Direction, correct: boolean) {
      const now = clock();
      await change({
        reviews: [{
          id: newId(), card_id: cardId, reviewed_at: now.toISOString(), local_day: localDay(now), direction, correct, dirty: true,
        }],
      });
    },

    async importRows(rows: LibraryData) {
      const mark = <T,>(list: T[]) => list.map((row) => ({ ...row, dirty: true }));
      await change({ decks: mark(rows.decks), cards: mark(rows.cards), reviews: mark(rows.reviews) });
    },

    // Used by sync.
    dirtyRows() {
      const pick = <T extends { dirty: boolean }>(map: Map<string, T>) => [...map.values()].filter((row) => row.dirty);
      return { decks: pick(decks), cards: pick(cards), reviews: pick(reviews) };
    },
    /** Marks rows as synced, unless they were edited again in the meantime. */
    async markSynced(sent: LocalRows) {
      const settle = <T extends { id: string; dirty: boolean }>(map: Map<string, T>, rows: T[] = []) =>
        rows.filter((row) => map.get(row.id) === row).map((row) => ({ ...row, dirty: false }));
      await save({
        decks: settle(decks, sent.decks),
        cards: settle(cards, sent.cards),
        reviews: settle(reviews, sent.reviews),
      });
    },
    /** Takes in rows from the online database. A newer unsynced edit here stays. */
    async receive(rows: { decks?: Deck[]; cards?: Card[]; reviews?: Review[] }) {
      const take = <T extends Deck | Card>(map: Map<string, Local<T>>, incoming: T[] = []) =>
        incoming
          .filter((row) => {
            const here = map.get(row.id);
            return !here?.dirty || here.updated_at <= row.updated_at;
          })
          .map((row) => ({ ...row, dirty: false }));
      await save({
        decks: take(decks, rows.decks),
        cards: take(cards, rows.cards),
        reviews: (rows.reviews ?? []).map((row) => ({ ...row, dirty: false })),
      });
    },
  };
}

export type Library = ReturnType<typeof createLibrary>;

function newId(): string {
  // Written out because crypto.randomUUID is missing on plain-http test pages.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
