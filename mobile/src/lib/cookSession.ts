import { useEffect, useState, useSyncExternalStore } from 'react';
import { Vibration } from 'react-native';

import { cancelTimerAlert, scheduleTimerAlert } from '@/lib/timerAlerts';

/** `step` is the step it was started from, so the same "15 minutos" on two steps are two timers. */
export type Timer = { id: number; step: number; label: string; seconds: number; endsAt: number };

/** Where you are in a recipe's cook mode: the page (0 ingredients, 1…n the steps, n+1 done), what's ticked, the timers. */
type Session = { page: number; checked: ReadonlySet<number>; timers: Timer[] };

const EMPTY: Session = { page: 0, checked: new Set(), timers: [] };

/**
 * Kept per recipe while the app runs, so leaving cook mode to look at the recipe (or the back
 * button) doesn't lose the step, the ticks or a running timer: back in cook mode it's all there.
 */
const sessions = new Map<string, Session>();
const listeners = new Set<() => void>();
let nextId = 0;

function set(id: string, change: (session: Session) => Partial<Session>) {
  const current = sessions.get(id) ?? EMPTY;
  sessions.set(id, { ...current, ...change(current) });
  listeners.forEach((listener) => listener());
  watch();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCookSession(id: string) {
  const session = useSyncExternalStore(subscribe, () => sessions.get(id) ?? EMPTY);
  return {
    ...session,
    setPage: (page: number) => set(id, () => ({ page })),
    toggle: (index: number) =>
      set(id, ({ checked }) => {
        const next = new Set(checked);
        if (next.has(index)) next.delete(index);
        else next.add(index);
        return { checked: next };
      }),
    /** `dish` names the recipe in the notification that rings when it ends, even with the phone locked. */
    startTimer: (seconds: number, label: string, step: number, dish?: string) =>
      set(id, ({ timers }) => {
        const timer = { id: ++nextId, step, label, seconds, endsAt: Date.now() + seconds * 1000 };
        scheduleTimerAlert(timer, dish);
        return { timers: [...timers, timer] };
      }),
    stopTimer: (timer: number) => {
      cancelTimerAlert(timer);
      set(id, ({ timers }) => ({ timers: timers.filter((t) => t.id !== timer) }));
    },
    /** Cooked: next time starts from the ingredients again. Timers still going keep going. */
    reset: () =>
      set(id, ({ timers }) => {
        const now = Date.now();
        timers.filter((t) => t.endsAt <= now).forEach((t) => cancelTimerAlert(t.id));
        return { page: 0, checked: new Set(), timers: timers.filter((t) => t.endsAt > now) };
      }),
  };
}

/** The time, every quarter second while a timer is counting down, for the clocks. */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [running]);
  return now;
}

// The phone buzzes when a timer ends, whichever screen is open (as long as the app is). With the
// app in the background its notification rings instead (timerAlerts), so coming back to one that
// ended a while ago doesn't buzz again.
const LATE = 3000;
const rung = new Set<number>();
let ticker: ReturnType<typeof setInterval> | null = null;

function watch() {
  const running = [...sessions.values()].some((s) => s.timers.some((t) => !rung.has(t.id)));
  if (running && !ticker) ticker = setInterval(ring, 500);
  if (!running && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

function ring() {
  const now = Date.now();
  const ended = [...sessions.values()].flatMap((s) => s.timers).filter((t) => t.endsAt <= now && !rung.has(t.id));
  if (!ended.length) return;
  ended.forEach((t) => rung.add(t.id));
  if (ended.some((t) => now - t.endsAt < LATE)) Vibration.vibrate([0, 500, 250, 500, 250, 500, 250, 500]);
  watch();
}
