import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import { readContent } from '../lib/content';
import type { CardContent } from '../lib/types';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';
import type { Remote } from './sync';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey: 'vocab-trainer-login', detectSessionInUrl: false },
});

export const remote: Remote = {
  async push(table, rows) {
    const { error } = await supabase.from(table).upsert(rows as never, {
      onConflict: 'user_id,id',
      ignoreDuplicates: table === 'reviews',
    });
    if (error) throw error;
  },
  async pull(table, after, limit) {
    let query = supabase.from(table).select('*');
    if (after) {
      query = query.or(`synced_at.gt."${after.synced_at}",and(synced_at.eq."${after.synced_at}",id.gt.${after.id})`);
    }
    const { data, error } = await query.order('synced_at').order('id').limit(limit);
    if (error) throw error;
    return data as never;
  },
};

export type LookupLanguage = 'auto' | 'it' | 'en' | 'de';
export interface Meaning {
  english: string;
  german: string;
}
export interface LookupResult {
  content: CardContent;
  otherMeanings: Meaning[];
}

/** Calls the lookup-word function in Supabase, which asks Claude. */
async function askClaude(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('lookup-word', { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response;
      const details = await response.json().catch(() => null);
      if (typeof details?.error?.message === 'string') throw new Error(details.error.message);
      if (response.status === 404) throw new Error('The lookup-word function is not set up in Supabase yet.');
      if (response.status === 401) throw new Error('Please sign in again.');
      throw new Error("The lookup didn't work. Try again in a moment.");
    }
    throw new Error("Couldn't reach the lookup. Check your connection and try again.");
  }
  return data;
}

export async function lookUpWord(word: string, language: LookupLanguage, meaning?: string): Promise<LookupResult> {
  const data = await askClaude({ word, language: language === 'auto' ? undefined : language, meaning });
  const content = readContent(data?.card);
  if (!content) throw new Error("Claude's answer was incomplete. Try again, or add the card by hand.");
  const others: unknown[] = Array.isArray(data.card.other_meanings) ? data.card.other_meanings : [];
  const otherMeanings = others.filter(
    (m): m is Meaning => typeof (m as Meaning)?.english === 'string' && typeof (m as Meaning)?.german === 'string',
  );
  return { content, otherMeanings };
}

/** One memory aid per word: empty if there is no good one, null if Claude skipped the word. */
export async function findMnemonics(words: Pick<CardContent, 'italian' | 'english' | 'german'>[]) {
  const data = await askClaude({ words });
  const mnemonics: unknown = data?.mnemonics;
  if (!Array.isArray(mnemonics) || mnemonics.length !== words.length) throw new Error("Claude's answer was incomplete. Try again.");
  return {
    mnemonics: mnemonics.map((m) => (typeof m === 'string' ? m : null)),
    usage: { input: Number(data.usage?.input_tokens) || 0, output: Number(data.usage?.output_tokens) || 0 },
  };
}
