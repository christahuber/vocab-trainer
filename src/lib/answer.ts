import type { CardContent, Direction } from './types';

export type Verdict =
  /** Right as typed. */
  | { result: 'right'; expected: string }
  /** Counts as right, but an accent or article was missing. */
  | { result: 'close'; expected: string }
  /** `german` is true when the German translation was typed instead. */
  | { result: 'wrong'; expected: string; german: boolean };

type Language = 'it' | 'en' | 'de';

const ARTICLES: Record<Language, RegExp> = {
  it: /^(?:(?:il|lo|la|i|gli|le|un|uno|una)\s+|(?:l|un)'\s*)(?=\S)/,
  en: /^(?:the|an|a|to)\s+(?=\S)/,
  de: /^(?:der|die|das|ein|eine)\s+(?=\S)/,
};

const GENDER: Record<string, 'm' | 'f'> = {
  il: 'm', lo: 'm', i: 'm', gli: 'm', un: 'm', uno: 'm',
  la: 'f', le: 'f', una: 'f', "un'": 'f',
};

function tidy(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc\u00b4`]/g, "'")
    .replace(/[.,;:!?"\u201c\u201d\u00ab\u00bb\u2026]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function withoutAccents(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([aeiou])'(?=\s|$)/g, '$1'); // "perche'" is a common way to type "perché"
}

function article(text: string, language: Language): string {
  return (ARTICLES[language].exec(text)?.[0] ?? '').replace(/\s+/g, '');
}

function withoutArticle(text: string, language: Language): string {
  return text.replace(ARTICLES[language], '');
}

/** "to go / to walk (on foot)" accepts "to go", "to walk" and "to walk on foot". */
export function alternatives(text: string): string[] {
  const found = new Set<string>();
  for (const part of [text, ...text.split(/\s*[/;,]\s*/)]) {
    found.add(tidy(part.replace(/[()]/g, ' ')));
    found.add(tidy(part.replace(/\([^)]*\)/g, ' ')));
  }
  found.delete('');
  return [...found];
}

function match(typed: string, answers: string[], language: Language): 'right' | 'close' | null {
  const given = tidy(typed);
  if (!given) return null;
  const options = answers.flatMap(alternatives);
  if (options.includes(given)) return 'right';

  const givenArticle = article(given, language);
  const givenBare = withoutAccents(withoutArticle(given, language));
  for (const option of options) {
    if (withoutAccents(withoutArticle(option, language)) !== givenBare) continue;
    // Leaving the article out is fine. The wrong gender is not.
    const typedGender = GENDER[givenArticle];
    const realGender = GENDER[article(option, language)];
    if (language === 'it' && typedGender && realGender && typedGender !== realGender) continue;
    return 'close';
  }
  return null;
}

export function checkAnswer(typed: string, card: CardContent, direction: Direction): Verdict {
  const toItalian = direction === 'en-it';
  const expected = toItalian ? card.italian : card.english;
  const accepted = toItalian ? card.accepted_italian : card.accepted_english;
  const result = match(typed, [expected, ...accepted], toItalian ? 'it' : 'en');
  if (result) return { result, expected };
  const german = !toItalian && match(typed, [card.german], 'de') !== null;
  return { result: 'wrong', expected, german };
}
