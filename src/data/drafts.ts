// Cards Claude has filled in that aren't saved yet. Kept on this device, so
// leaving the screen or closing the app doesn't lose them.
import { useSyncExternalStore } from 'react';
import type { CardContent } from '../lib/types';
import { onErase, store } from './app';
import { lookUpWord } from './supabase';
import type { LookupLanguage, Meaning } from './supabase';

export interface Draft {
  id: string;
  deckId: string;
  word: string;
  language: LookupLanguage;
  meaning?: string;
  state: 'looking' | 'ready' | 'failed';
  content: CardContent | null;
  otherMeanings: Meaning[];
  error: string | null;
}

let drafts: Draft[] = [];
let loaded = false;
let counter = 0;
const listeners = new Set<() => void>();

function set(next: Draft[]) {
  drafts = next;
  listeners.forEach((listener) => listener());
  void store.setMeta('drafts', drafts).catch(console.error);
}

export async function loadDrafts() {
  if (loaded) return;
  loaded = true;
  const saved = (await store.getMeta<Draft[]>('drafts')) ?? [];
  const interrupted = saved.map((d): Draft =>
    d.state === 'looking' ? { ...d, state: 'failed', error: 'The lookup was interrupted.' } : d);
  if (interrupted.length) set([...interrupted, ...drafts]);
}

export const useDrafts = (): Draft[] =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => drafts, () => drafts);

export const editDraft = (id: string, change: Partial<Draft>) => {
  if (drafts.some((d) => d.id === id)) set(drafts.map((d) => (d.id === id ? { ...d, ...change } : d)));
};
export const removeDrafts = (ids: string[]) => set(drafts.filter((d) => !ids.includes(d.id)));

const waiting: string[] = [];
onErase(() => {
  drafts = [];
  waiting.length = 0;
  listeners.forEach((listener) => listener());
});

let active = 0;
const AT_ONCE = 3;

function next() {
  while (active < AT_ONCE && waiting.length) {
    const id = waiting.shift()!;
    const draft = drafts.find((d) => d.id === id);
    if (!draft) continue;
    active++;
    lookUpWord(draft.word, draft.language, draft.meaning)
      .then(({ content, otherMeanings }) => editDraft(id, { state: 'ready', content, otherMeanings, error: null }))
      .catch((error: Error) => editDraft(id, { state: 'failed', error: error.message }))
      .finally(() => { active--; next(); });
  }
}

export function lookUp(deckId: string, words: string[], language: LookupLanguage) {
  const added = words.map((word): Draft => ({
    id: `${Date.now()}-${++counter}`, deckId, word, language, state: 'looking', content: null, otherMeanings: [], error: null,
  }));
  set([...drafts, ...added]);
  waiting.push(...added.map((d) => d.id));
  next();
}

export function lookUpAgain(id: string, meaning?: string) {
  const draft = drafts.find((d) => d.id === id);
  if (!draft) return;
  editDraft(id, { state: 'looking', error: null, meaning: meaning ?? draft.meaning });
  waiting.push(id);
  next();
}
