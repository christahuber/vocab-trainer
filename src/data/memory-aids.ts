// Asks Claude for memory aids for words that were saved without one. Runs only
// when the person starts it, because it uses their Claude credit.
import { useSyncExternalStore } from 'react';
import type { Card } from '../lib/types';
import { library, onErase } from './app';
import { findMnemonics } from './supabase';

const BATCH = 10;
const AT_ONCE = 3;
/** Claude Opus 5.6, in dollars per token. */
const PRICE = { input: 4 / 1e6, output: 20 / 1e6 };
/** A guess per word, used until a first run has shown the real cost. */
const GUESS = 0.003;

export interface AidsRun {
  running: boolean;
  total: number;
  done: number;
  /** Words that got a memory aid. The others had no good one. */
  found: number;
  cost: number;
  error: string | null;
}

let run: AidsRun | null = null;
let stopped = false;
const listeners = new Set<() => void>();
function update(next: AidsRun | null) {
  run = next;
  listeners.forEach((listener) => listener());
}
export const useAidsRun = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => run, () => run);

export const withoutAid = (cards: Card[]) => cards.filter((card) => typeof card.mnemonic !== 'string');
export const costOf = (words: number, last: AidsRun | null) => words * (last?.done ? last.cost / last.done : GUESS);
export const stopAids = () => { stopped = true; };
onErase(() => { stopped = true; update(null); });

export async function addAids(cards: Card[]) {
  if (run?.running) return;
  stopped = false;
  const mine: AidsRun = { running: true, total: cards.length, done: 0, found: 0, cost: 0, error: null };
  update({ ...mine });
  const waiting = [...cards];
  const worker = async () => {
    while (!stopped && !mine.error && waiting.length) {
      const batch = waiting.splice(0, BATCH);
      try {
        const { mnemonics, usage } = await findMnemonics(batch.map(({ italian, english, german }) => ({ italian, english, german })));
        mine.cost += usage.input * PRICE.input + usage.output * PRICE.output;
        if (!run) return; // signed out in the meantime
        const answers = batch.flatMap(({ id }, i) => (mnemonics[i] === null ? [] : [{ id, mnemonic: mnemonics[i]! }]));
        await library.addMnemonics(answers);
        mine.done += batch.length;
        mine.found += answers.filter((a) => a.mnemonic).length;
      } catch (error) {
        mine.error = (error as Error).message;
      }
      if (run) update({ ...mine });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  mine.running = false;
  if (run) update({ ...mine });
}
