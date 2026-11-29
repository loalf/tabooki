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

/** "Ana y Leo", "Ana, Leo y Eva". By hand: Hermes has no Intl.ListFormat. */
export function formatNames(names: string[], locale: string): string {
  if (names.length < 2) return names[0] ?? '';
  const and = locale.startsWith('en') ? 'and' : 'y';
  return `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
}

/** "Hoy", "Ayer", "Hace 3 días": calendar days before today. */
export function formatDaysAgo(date: Date, locale: string, now = new Date()): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.max(0, Math.round((day(now) - day(date)) / 86_400_000));
  // By hand: Hermes has no Intl.RelativeTimeFormat.
  const en = locale.startsWith('en');
  if (days === 0) return en ? 'Today' : 'Hoy';
  if (days === 1) return en ? 'Yesterday' : 'Ayer';
  return en ? `${days} days ago` : `Hace ${days} días`;
}

/** "4 dic", "Dec 4". */
export function formatDayShort(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date).replace('.', '').replace(' de ', ' ');
}
