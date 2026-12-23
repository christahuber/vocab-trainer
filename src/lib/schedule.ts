import type { Review } from './types';

/** Days to wait after 1, 2, 3... first-try right answers in a row. */
export const INTERVALS = [1, 3, 7, 14, 30, 60] as const;

export interface CardSchedule {
  /** Right answers in a row, counted once per due day. */
  streak: number;
  /** The day the card is next due, or null if it has never been practised. */
  due: string | null;
}

export const NEW_CARD: CardSchedule = { streak: 0, due: null };

export function localDay(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Works out when a card is due from every answer ever given to it.
 *
 * Only the first answer of a day moves the schedule, so getting a word right
 * later in the same session doesn't cancel the mistake. Practising early can
 * reset a card, but can't push it further away.
 */
export function scheduleFor(reviews: readonly Review[]): CardSchedule {
  const ordered = [...reviews].sort(
    (a, b) => compare(a.reviewed_at, b.reviewed_at) || compare(a.id, b.id),
  );
  let state = NEW_CARD;
  let lastDay = '';
  for (const review of ordered) {
    if (review.local_day <= lastDay) continue;
    lastDay = review.local_day;
    if (!review.correct) {
      state = { streak: 0, due: addDays(review.local_day, 1) };
    } else if (state.due === null || review.local_day >= state.due) {
      const streak = state.streak + 1;
      const wait = INTERVALS[Math.min(streak, INTERVALS.length) - 1]!;
      state = { streak, due: addDays(review.local_day, wait) };
    }
  }
  return state;
}

export function isDue(schedule: CardSchedule, today: string): boolean {
  return schedule.due === null || schedule.due <= today;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
