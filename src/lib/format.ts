import { addDays } from './schedule';
import type { CardSchedule } from './schedule';

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${count(minutes, 'minute')} ago`;
  if (minutes < 60 * 24) return `${count(Math.floor(minutes / 60), 'hour')} ago`;
  return `${count(Math.floor(minutes / 1440), 'day')} ago`;
}

export function dueText(schedule: CardSchedule | undefined, today: string): string {
  if (!schedule?.due) return 'New';
  if (schedule.due <= today) return 'Due';
  if (schedule.due === addDays(today, 1)) return 'Tomorrow';
  const days = Math.round((Date.parse(schedule.due) - Date.parse(today)) / 86_400_000);
  return `In ${days} days`;
}
