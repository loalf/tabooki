import type { LucideIcon } from 'lucide-react-native';

/**
 * One short message at a time, at the bottom ("Comida fuera · Deshacer"). A tiny store instead of
 * a context, so a sheet that just closed can still show one.
 */
export type Toast = { id: number; title: string; icon?: LucideIcon; tone?: 'success' | 'error'; action?: { label: string; run: () => void } };

let current: Toast | null = null;
let next = 1;
const listeners = new Set<(toast: Toast | null) => void>();

export function toast(t: Omit<Toast, 'id'>): void {
  current = { ...t, id: next++ };
  listeners.forEach((l) => l(current));
}

export function dismissToast(id?: number): void {
  if (id !== undefined && current?.id !== id) return;
  current = null;
  listeners.forEach((l) => l(null));
}

export function onToast(listener: (toast: Toast | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
