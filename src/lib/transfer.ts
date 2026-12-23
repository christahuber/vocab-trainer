import { readContent } from './content';
import { LIMITS } from './types';
import type { Card, Deck, Review } from './types';

export interface Library {
  decks: Deck[];
  cards: Card[];
  reviews: Review[];
}

export interface ExportFile extends Library {
  app: 'vocab-trainer';
  version: 1;
  exported_at: string;
}

export interface ImportPlan extends Library {
  counts: { newDecks: number; newCards: number; changedCards: number; newReviews: number; skipped: number };
}

export function toExport(library: Library, now = new Date()): ExportFile {
  const decks = library.decks.filter((d) => !d.deleted);
  const deckIds = new Set(decks.map((d) => d.id));
  const cards = library.cards.filter((c) => !c.deleted && deckIds.has(c.deck_id));
  const cardIds = new Set(cards.map((c) => c.id));
  return {
    app: 'vocab-trainer',
    version: 1,
    exported_at: now.toISOString(),
    decks: decks.map(({ id, name, created_at, updated_at, deleted }) => ({ id, name, created_at, updated_at, deleted })),
    cards: cards.map((c) => ({ ...pickCard(c), ...readContent(c)! })),
    reviews: library.reviews
      .filter((r) => cardIds.has(r.card_id))
      .map(({ id, card_id, reviewed_at, local_day, direction, correct }) => ({ id, card_id, reviewed_at, local_day, direction, correct })),
  };
}

const pickCard = ({ id, deck_id, created_at, updated_at, deleted }: Card) => ({ id, deck_id, created_at, updated_at, deleted });

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
const time = (value: unknown): string | null => {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
};

/**
 * Works out what a file would change without changing anything.
 * The version in the file is used only where it is newer than the one here.
 */
export function planImport(text: string, current: Library, now = new Date()): ImportPlan {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("This file can't be read. Choose a file exported from this app.");
  }
  if (file?.app !== 'vocab-trainer' || !Array.isArray(file.decks) || !Array.isArray(file.cards)) {
    throw new Error("This isn't a vocab trainer export.");
  }
  if (file.version !== 1) throw new Error('This file comes from a newer version of the app.');

  const stamp = now.toISOString();
  const plan: ImportPlan = {
    decks: [], cards: [], reviews: [],
    counts: { newDecks: 0, newCards: 0, changedCards: 0, newReviews: 0, skipped: 0 },
  };
  const decksHere = new Map(current.decks.map((d) => [d.id, d]));
  const cardsHere = new Map(current.cards.map((c) => [c.id, c]));
  const usableDecks = new Set(current.decks.filter((d) => !d.deleted).map((d) => d.id));
  const usableCards = new Set(current.cards.filter((c) => !c.deleted).map((c) => c.id));

  // Something deleted here but present in the file is brought back, stamped as
  // a new edit so that it wins over the deletion on the other device too.
  const decide = (here: { updated_at: string; deleted: boolean } | undefined, updated: string) => {
    if (!here) return updated;
    if (here.deleted) return stamp;
    return updated > here.updated_at ? updated : null;
  };

  for (const raw of file.decks as Record<string, unknown>[]) {
    const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, LIMITS.deckName) : '';
    if (!isId(raw?.id) || !name) { plan.counts.skipped++; continue; }
    const here = decksHere.get(raw.id);
    const updated = decide(here, time(raw.updated_at) ?? stamp);
    usableDecks.add(raw.id);
    if (!updated) continue;
    plan.decks.push({ id: raw.id, name, created_at: time(raw.created_at) ?? stamp, updated_at: updated, deleted: false });
    if (!here || here.deleted) plan.counts.newDecks++;
  }

  for (const raw of file.cards as Record<string, unknown>[]) {
    const content = readContent(raw);
    if (!content || !isId(raw.id) || !isId(raw.deck_id) || !usableDecks.has(raw.deck_id)) { plan.counts.skipped++; continue; }
    const here = cardsHere.get(raw.id);
    const updated = decide(here, time(raw.updated_at) ?? stamp);
    usableCards.add(raw.id);
    if (!updated) continue;
    plan.cards.push({ ...content, id: raw.id, deck_id: raw.deck_id, created_at: time(raw.created_at) ?? stamp, updated_at: updated, deleted: false });
    if (!here || here.deleted) plan.counts.newCards++;
    else plan.counts.changedCards++;
  }

  const reviewsHere = new Set(current.reviews.map((r) => r.id));
  for (const raw of (Array.isArray(file.reviews) ? file.reviews : []) as Record<string, unknown>[]) {
    const at = time(raw?.reviewed_at);
    const valid = isId(raw?.id) && isId(raw.card_id) && usableCards.has(raw.card_id) && at
      && typeof raw.local_day === 'string' && DAY.test(raw.local_day)
      && (raw.direction === 'it-en' || raw.direction === 'en-it') && typeof raw.correct === 'boolean';
    if (!valid) { plan.counts.skipped++; continue; }
    if (reviewsHere.has(raw.id as string)) continue;
    plan.reviews.push({
      id: raw.id as string, card_id: raw.card_id as string, reviewed_at: at, local_day: raw.local_day as string,
      direction: raw.direction as Review['direction'], correct: raw.correct as boolean,
    });
    plan.counts.newReviews++;
  }
  return plan;
}
