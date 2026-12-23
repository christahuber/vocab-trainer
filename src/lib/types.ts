export type Direction = 'it-en' | 'en-it';
export type Mode = Direction | 'random';

export const PERSONS = ['io', 'tu', 'lui_lei', 'noi', 'voi', 'loro'] as const;
export type Person = (typeof PERSONS)[number];
export const TENSES = ['presente', 'passato_prossimo', 'congiuntivo_presente'] as const;
export type Tense = (typeof TENSES)[number];
export type Conjugation = Record<Tense, Record<Person, string>>;

/** The part of a card a person edits. */
export interface CardContent {
  italian: string;
  english: string;
  german: string;
  accepted_italian: string[];
  accepted_english: string[];
  conjugation: Conjugation | null;
  example_it: string;
  example_en: string;
  note: string;
  /** Memory aid. Empty when there is no good one, null when Claude hasn't been asked yet. */
  mnemonic: string | null;
}

interface Synced {
  id: string;
  created_at: string;
  /** ISO time in UTC. Decides which of two edits wins. */
  updated_at: string;
  deleted: boolean;
}

export interface Deck extends Synced {
  name: string;
}

export interface Card extends Synced, CardContent {
  deck_id: string;
}

/** One answer. Reviews are only ever added, never changed. */
export interface Review {
  id: string;
  card_id: string;
  reviewed_at: string;
  /** The date on the person's own calendar, YYYY-MM-DD. */
  local_day: string;
  direction: Direction;
  correct: boolean;
}

export const LIMITS = { deckName: 200, word: 500 } as const;

export function emptyContent(): CardContent {
  return {
    italian: '',
    english: '',
    german: '',
    accepted_italian: [],
    accepted_english: [],
    conjugation: null,
    example_it: '',
    example_en: '',
    note: '',
    mnemonic: null,
  };
}

export function emptyConjugation(): Conjugation {
  const persons = () => Object.fromEntries(PERSONS.map((p) => [p, ''])) as Record<Person, string>;
  return { presente: persons(), passato_prossimo: persons(), congiuntivo_presente: persons() };
}
