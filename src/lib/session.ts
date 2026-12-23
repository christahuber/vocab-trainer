import type { CardSchedule } from './schedule';
import type { Card, Direction, Mode } from './types';

export const SESSION_SIZE = 20;
/** How many other cards come before a wrong one returns. */
export const REPEAT_AFTER = 4;

export interface QueueItem {
  cardId: string;
  direction: Direction;
  /** True when the card was already answered wrong in this session. */
  repeat: boolean;
}

type Random = () => number;

export function pickDirection(mode: Mode, random: Random = Math.random): Direction {
  if (mode !== 'random') return mode;
  return random() < 0.5 ? 'it-en' : 'en-it';
}

/** The most overdue cards first, new cards last, then shuffled. */
export function buildQueue(
  cards: readonly Card[],
  schedules: ReadonlyMap<string, CardSchedule>,
  mode: Mode,
  random: Random = Math.random,
  size = SESSION_SIZE,
): QueueItem[] {
  const due = (card: Card) => schedules.get(card.id)?.due ?? '9999';
  const chosen = shuffle(cards, random)
    .sort((a, b) => (due(a) < due(b) ? -1 : due(a) > due(b) ? 1 : 0))
    .slice(0, size);
  return shuffle(chosen, random).map((card) => ({
    cardId: card.id,
    direction: pickDirection(mode, random),
    repeat: false,
  }));
}

/** Moves on from the first card. A wrong one comes back a few cards later. */
export function advance(
  queue: readonly QueueItem[],
  correct: boolean,
  mode: Mode,
  random: Random = Math.random,
): QueueItem[] {
  const [current, ...rest] = queue;
  if (!current || correct) return rest;
  const again: QueueItem = { ...current, direction: pickDirection(mode, random), repeat: true };
  return [...rest.slice(0, REPEAT_AFTER), again, ...rest.slice(REPEAT_AFTER)];
}

function shuffle<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
