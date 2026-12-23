import type { CardContent, Direction } from './types';

export interface Verdict {
  /** "close" counts as right, but an accent or an Italian article was missing. */
  result: 'right' | 'close' | 'wrong';
  /** The correct form of what was typed, or every main answer if it was wrong. */
  expected: string[];
}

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

/** German typed without umlaut keys: "Tuer" for "Tür", "Strasse" for "Straße". */
function spellOut(text: string): string {
  return text.replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue');
}

function compare(given: string, option: string, language: Language): 'right' | 'close' | null {
  if (given === option) return 'right';
  let typed = withoutArticle(given, language);
  let real = withoutArticle(option, language);
  if (language === 'it') {
    // The article shows the gender, so it's worth learning: leaving it out is
    // pointed out, and the wrong gender is wrong.
    const typedGender = GENDER[article(given, language)];
    const realGender = GENDER[article(option, language)];
    if (typedGender && realGender && typedGender !== realGender) return null;
  } else {
    // English and German are the known side, so their articles don't matter.
    if (typed === real) return 'right';
    if (language === 'de') {
      if (spellOut(typed) === spellOut(real)) return 'right';
      typed = typed.replace(/ß/g, 'ss');
      real = real.replace(/ß/g, 'ss');
    }
  }
  return withoutAccents(typed) === withoutAccents(real) ? 'close' : null;
}

export function checkAnswer(typed: string, card: CardContent, direction: Direction): Verdict {
  const answers: [string, Language][] = direction === 'en-it'
    ? [card.italian, ...card.accepted_italian].map((text) => [text, 'it'])
    : [...[card.english, ...card.accepted_english].map((text): [string, Language] => [text, 'en']), [card.german, 'de']];
  const given = tidy(typed);
  let close: string | null = null;
  if (given) {
    for (const [answer, language] of answers) {
      for (const option of alternatives(answer)) {
        const result = compare(given, option, language);
        if (result === 'right') return { result, expected: [answer] };
        if (result === 'close') close ??= answer;
      }
    }
  }
  if (close !== null) return { result: 'close', expected: [close] };
  const main = direction === 'en-it' ? [card.italian] : [card.english, card.german];
  return { result: 'wrong', expected: main.filter(Boolean) };
}
