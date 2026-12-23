import { emptyConjugation, LIMITS, PERSONS, TENSES } from './types';
import type { CardContent, Conjugation } from './types';

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const strings = (value: unknown) =>
  Array.isArray(value) ? [...new Set(value.map(str).filter(Boolean))] : [];

/** Reads card content from outside the app: Claude's answer or an imported file. */
export function readContent(value: unknown): CardContent | null {
  if (!isObject(value)) return null;
  const italian = str(value.italian);
  const english = str(value.english);
  if (!italian || !english) return null;
  if (italian.length > LIMITS.word || english.length > LIMITS.word) return null;
  return {
    italian,
    english,
    german: str(value.german),
    accepted_italian: strings(value.accepted_italian),
    accepted_english: strings(value.accepted_english),
    conjugation: readConjugation(value.conjugation),
    example_it: str(value.example_it),
    example_en: str(value.example_en),
    note: str(value.note),
    mnemonic: typeof value.mnemonic === 'string' ? value.mnemonic.trim() : null,
  };
}

export function readConjugation(value: unknown): Conjugation | null {
  if (!isObject(value)) return null;
  const result = emptyConjugation();
  let filled = false;
  for (const tense of TENSES) {
    const forms = value[tense];
    if (!isObject(forms)) continue;
    for (const person of PERSONS) {
      result[tense][person] = str(forms[person]);
      filled ||= result[tense][person] !== '';
    }
  }
  return filled ? result : null;
}

/** Trims what was typed and drops an empty conjugation table. */
export function cleanContent(content: CardContent): CardContent {
  return (
    readContent(content) ?? {
      ...content,
      italian: content.italian.trim(),
      english: content.english.trim(),
    }
  );
}

export function contentProblem(content: CardContent): string | null {
  if (!content.italian.trim()) return 'Add the Italian word.';
  if (!content.english.trim()) return 'Add the English translation.';
  if (content.italian.length > LIMITS.word || content.english.length > LIMITS.word) {
    return `Keep words under ${LIMITS.word} characters.`;
  }
  return null;
}
