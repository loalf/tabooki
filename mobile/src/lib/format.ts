import { addDays, parseIsoDate } from './week';

/** "sábado 28 de noviembre" (no comma: the .pen sets it as one line of small caps). */
export function formatDayLong(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' })
    .format(parseIsoDate(iso))
    .replace(',', '');
}

/** "lunes" */
export function formatWeekday(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(parseIsoDate(iso));
}

/** "23 – 29 nov", or "30 nov – 6 dic" across months. */
export function formatWeek(monday: string, locale: string): string {
  const start = parseIsoDate(monday);
  const end = parseIsoDate(addDays(monday, 6));
  const dayMonth = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const tidy = (s: string) => s.replace('.', '').replace(' de ', ' ');
  if (start.getMonth() === end.getMonth()) return `${start.getDate()} – ${tidy(dayMonth.format(end))}`;
  return `${tidy(dayMonth.format(start))} – ${tidy(dayMonth.format(end))}`;
}

/** "1.160" in Spanish, "1,160" in English. */
export function formatNumber(n: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n);
}

/** Whole weeks between two days, at least 1. */
export function weeksBetween(from: string, to: string): number {
  const days = Math.round((parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / 86_400_000);
  return Math.max(1, Math.floor(days / 7));
}
