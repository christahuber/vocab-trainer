import { describe, expect, it } from 'vitest';
import { checkAnswer } from '../src/lib/answer';
import { addDays, isDue, localDay, scheduleFor } from '../src/lib/schedule';
import { advance, buildQueue, REPEAT_AFTER } from '../src/lib/session';
import type { QueueItem } from '../src/lib/session';
import { planImport, toExport } from '../src/lib/transfer';
import { emptyContent } from '../src/lib/types';
import type { Card, Review } from '../src/lib/types';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const review = (day: string, correct: boolean, time = '10:00'): Review => ({
  id: uuid(), card_id: 'c', reviewed_at: `${day}T${time}:00.000Z`, local_day: day, direction: 'it-en', correct,
});
const card = (over: Partial<Card> = {}): Card => ({
  ...emptyContent(), id: uuid(), deck_id: 'd', italian: 'il cane', english: 'the dog', german: 'der Hund',
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted: false, ...over,
});

describe('repeat schedule', () => {
  it('waits 1, 3, 7, 14, 30, 60 and then 60 days after right answers', () => {
    const reviews: Review[] = [];
    let day = '2026-01-01';
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      reviews.push(review(day, true));
      const { due } = scheduleFor(reviews);
      waits.push((Date.parse(due!) - Date.parse(day)) / 864e5);
      day = due!;
    }
    expect(waits).toEqual([1, 3, 7, 14, 30, 60, 60]);
  });
  it('brings a wrong word back every day until it is right on the first try', () => {
    const r = [review('2026-01-01', true), review('2026-01-02', false)];
    expect(scheduleFor(r).due).toBe('2026-01-03');
    r.push(review('2026-01-02', true, '10:05')); // right later the same day
    expect(scheduleFor(r).due).toBe('2026-01-03');
    r.push(review('2026-01-03', false));
    expect(scheduleFor(r).due).toBe('2026-01-04');
    r.push(review('2026-01-04', true));
    expect(scheduleFor(r)).toEqual({ streak: 1, due: '2026-01-05' });
  });
  it('brings a word back the next day after any mistake, even if it was right before or after', () => {
    const known = [review('2026-01-01', true), review('2026-01-02', true)]; // due 01-05
    const day = (...answers: [string, boolean][]) =>
      scheduleFor([...known, ...answers.map(([time, correct]) => review('2026-01-05', correct, time))]);
    expect(day(['10:00', true]).due).toBe('2026-01-12');
    expect(day(['10:00', false], ['10:05', true], ['20:00', true])).toEqual({ streak: 0, due: '2026-01-06' });
    expect(day(['10:00', true], ['20:00', false], ['20:05', true])).toEqual({ streak: 0, due: '2026-01-06' });
  });
  it('gives the same result whatever order two devices sync in', () => {
    const r = [review('2026-01-01', true), review('2026-01-02', false, '09:00'), review('2026-01-02', true, '18:00')];
    expect(scheduleFor([...r].reverse())).toEqual(scheduleFor(r));
  });
  it('does not push a card further away when practised early', () => {
    const r = [review('2026-01-01', true), review('2026-01-02', true)]; // due 01-05
    expect(scheduleFor([...r, review('2026-01-03', true)]).due).toBe('2026-01-05');
    expect(scheduleFor([...r, review('2026-01-03', false)]).due).toBe('2026-01-04');
  });
  it('handles month ends, clock changes and local dates', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(localDay(new Date(2026, 11, 3, 0, 5))).toBe('2026-12-03');
    expect(isDue({ streak: 0, due: null }, '2026-01-01')).toBe(true);
    expect(isDue({ streak: 1, due: '2026-01-02' }, '2026-01-01')).toBe(false);
  });
});

describe('checking typed answers', () => {
  const it_ = (typed: string, over = {}) => checkAnswer(typed, card(over), 'en-it').result;
  const en = (typed: string, over = {}) => checkAnswer(typed, card(over), 'it-en');
  it('ignores capitals, spaces and end punctuation', () => {
    expect(it_('  IL  Cane. ')).toBe('right');
    expect(en('The Dog').result).toBe('right');
  });
  it('counts a missing Italian article or accent as right, and says so', () => {
    expect(it_('cane')).toBe('close');
    expect(it_('citta', { italian: 'la città' })).toBe('close');
    expect(it_("la citta'", { italian: 'la città' })).toBe('close');
    expect(it_('perche', { italian: 'perché' })).toBe('close');
    expect(it_('amica', { italian: "l'amica" })).toBe('close');
    expect(it_('l’amica', { italian: "l'amica" })).toBe('right');
  });
  it('marks the wrong gender, another word and nothing at all as wrong', () => {
    expect(it_('la cane')).toBe('wrong');
    expect(it_('un cane')).toBe('close');
    expect(it_('gatto')).toBe('wrong');
    expect(it_('')).toBe('wrong');
    expect(it_('il')).toBe('wrong');
  });
  it('accepts other listed answers and alternatives', () => {
    expect(en('hound', { accepted_english: ['the hound'] }).result).toBe('right');
    expect(en('to walk', { english: 'to go / to walk' }).result).toBe('right');
    expect(en('to walk', { english: 'to walk (on foot)' }).result).toBe('right');
  });
  it('accepts English and German, with or without the article', () => {
    for (const typed of ['the dog', 'dog', 'a dog', 'der Hund', 'Hund', 'hund', 'ein Hund']) expect(en(typed).result, typed).toBe('right');
    expect(en('go', { english: 'to go', german: 'gehen' }).result).toBe('right');
    expect(en('gehen', { english: 'to go', german: 'gehen' }).result).toBe('right');
    expect(en('cat')).toEqual({ result: 'wrong', expected: ['the dog', 'der Hund'] });
    expect(en('the').result).toBe('wrong');
    expect(en('der').result).toBe('wrong');
    expect(en('', { german: '' })).toEqual({ result: 'wrong', expected: ['the dog'] });
    expect(it_('der Hund')).toBe('wrong');
    expect(it_('the dog')).toBe('wrong');
  });
  it('accepts German typed without umlaut keys, and points out a missing umlaut', () => {
    const door = { english: 'the door', german: 'die Tür' };
    expect(en('Tuer', door).result).toBe('right');
    expect(en('Tur', door)).toEqual({ result: 'close', expected: ['die Tür'] });
    expect(en('Strasse', { english: 'the street', german: 'die Straße' }).result).toBe('right');
    expect(en('Bank', { english: 'the bench', german: 'die Bank / die Sitzbank' }).result).toBe('right');
  });
});

describe('practice session', () => {
  const item = (cardId: string): QueueItem => ({ cardId, direction: 'it-en', repeat: false });
  it('brings a wrong card back a few cards later, and drops a right one', () => {
    const queue = ['a', 'b', 'c', 'd', 'e', 'f'].map(item);
    expect(advance(queue, true, 'it-en').map((i) => i.cardId)).toEqual(['b', 'c', 'd', 'e', 'f']);
    const again = advance(queue, false, 'it-en');
    expect(again.map((i) => i.cardId)).toEqual(['b', 'c', 'd', 'e', 'a', 'f']);
    expect(again[REPEAT_AFTER]!.repeat).toBe(true);
    expect(advance([item('a')], false, 'it-en').map((i) => i.cardId)).toEqual(['a']);
  });
  it('takes the most overdue cards first', () => {
    const cards = [card(), card(), card()];
    const schedules = new Map([
      [cards[1]!.id, { streak: 1, due: '2026-01-01' }],
      [cards[2]!.id, { streak: 1, due: '2026-01-05' }],
    ]);
    const queue = buildQueue(cards, schedules, 'en-it', Math.random, 2);
    expect(queue.map((i) => i.cardId).sort()).toEqual([cards[1]!.id, cards[2]!.id].sort());
    expect(queue.every((i) => i.direction === 'en-it')).toBe(true);
  });
  it('shows both directions in random mode', () => {
    const queue = buildQueue(Array.from({ length: 60 }, () => card()), new Map(), 'random', Math.random, 60);
    expect(new Set(queue.map((i) => i.direction)).size).toBe(2);
  });
});

describe('export and import', () => {
  const deck = { id: uuid(), name: 'Base', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted: false };
  const one = card({ deck_id: deck.id });
  const answer = { ...review('2026-01-02', true), card_id: one.id };
  const library = { decks: [deck], cards: [one], reviews: [answer] };
  const empty = { decks: [], cards: [], reviews: [] };
  const text = JSON.stringify(toExport(library));

  it('restores everything into an empty app', () => {
    const plan = planImport(text, empty);
    expect({ decks: plan.decks, cards: plan.cards, reviews: plan.reviews }).toEqual(library);
  });
  it('changes nothing when the file matches, and keeps newer edits', () => {
    expect(planImport(text, library)).toMatchObject({ decks: [], cards: [], reviews: [] });
    const newer = { ...library, cards: [{ ...one, english: 'hound', updated_at: '2026-02-01T00:00:00.000Z' }] };
    expect(planImport(text, newer).cards).toEqual([]);
    expect(planImport(JSON.stringify(toExport(newer)), library).counts.changedCards).toBe(1);
  });
  it('brings back deleted words as a fresh edit', () => {
    const gone = { ...library, cards: [{ ...one, deleted: true, updated_at: '2026-03-01T00:00:00.000Z' }] };
    const plan = planImport(text, gone, new Date('2026-04-01T00:00:00Z'));
    expect(plan.cards[0]).toMatchObject({ deleted: false, updated_at: '2026-04-01T00:00:00.000Z' });
  });
  it('leaves deleted things out of the export', () => {
    expect(toExport({ ...library, decks: [{ ...deck, deleted: true }] })).toMatchObject({ decks: [], cards: [], reviews: [] });
  });
  it('refuses other files and skips broken rows', () => {
    expect(() => planImport('hello', empty)).toThrow(/can't be read/);
    expect(() => planImport('{"a":1}', empty)).toThrow(/isn't a vocab trainer/);
    expect(() => planImport('null', empty)).toThrow(/isn't a vocab trainer/);
    const broken = JSON.stringify({ ...toExport(library), cards: [{ id: 'x' }, null, ...library.cards] });
    expect(planImport(broken, empty).counts).toMatchObject({ newCards: 1, skipped: 2 });
  });
});
