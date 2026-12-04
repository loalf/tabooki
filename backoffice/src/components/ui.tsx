import { Check, Globe, ImageOff, Minus, Music2, X } from 'lucide-react'
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react'
import type { RecipeState } from '@/api/admin'
import { cn } from '@/lib/cn'
import { media } from '@/lib/format'

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger'

/** 40px controls; outline and hard shadow only on primary and secondary (what you press). */
export function Button({ kind = 'secondary', icon, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: ButtonKind; icon?: ReactNode }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-bold whitespace-nowrap transition active:translate-y-px disabled:opacity-50',
        kind === 'primary' && 'border-2 border-ink bg-action text-on-action shadow-press',
        kind === 'secondary' && 'border-2 border-ink bg-surface text-ink shadow-press',
        kind === 'ghost' && 'text-ink hover:bg-sunk',
        kind === 'danger' && 'text-action hover:bg-tint',
        className,
      )}
    >
      {icon}
      {children}
    </button>
  )
}

const STATES: Record<RecipeState | 'draft' | 'retired', { label: string; className: string; dot: string }> = {
  published: { label: 'Publicada', className: 'bg-sunk', dot: 'bg-ink' },
  review: { label: 'Por revisar', className: 'bg-yolk', dot: 'bg-ink' },
  ready: { label: 'Lista', className: 'bg-tint', dot: 'bg-action' },
  corrected: { label: 'Corregida', className: 'bg-tint', dot: 'bg-action' },
  retiring: { label: 'Se retira', className: 'bg-tint', dot: 'bg-action' },
  extracting: { label: 'Extrayendo…', className: 'bg-surface border-[1.5px] border-line', dot: 'bg-muted' },
  failed: { label: 'Sin receta', className: 'bg-surface border-[1.5px] border-action text-action', dot: 'bg-action' },
  draft: { label: 'Borrador', className: 'bg-surface border-[1.5px] border-line', dot: 'bg-muted' },
  retired: { label: 'Retirado', className: 'border-[1.5px] border-line text-muted', dot: 'bg-line' },
}

/** A recipe's or a pack's state (BO/Estado in the design). */
export function StatePill({ state, pack, label: text }: { state: string; pack?: boolean; label?: string }) {
  const key = (pack && state === 'published' ? 'published' : state) as keyof typeof STATES
  const s = STATES[key] ?? STATES.draft
  const label = text ?? (pack && state === 'published' ? 'Publicado' : pack && state === 'retired' ? 'Retirado' : s.label)
  return (
    <span className={cn('inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-xs font-bold whitespace-nowrap', s.className)}>
      <span className={cn('size-2 rounded-full', s.dot)} />
      {label}
    </span>
  )
}

/** BO/Casilla: ticked, partly ticked (some of a list) or not. */
export function Checkbox({ checked, mixed, onChange, label }: { checked: boolean; mixed?: boolean; onChange: () => void; label: string }) {
  const on = checked || mixed
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={mixed ? 'mixed' : checked}
      aria-label={label}
      onClick={onChange}
      className={cn('grid size-[18px] place-items-center rounded-[5px] border-[1.5px] border-ink', on ? 'bg-ink text-on-action' : 'bg-surface hover:bg-tint')}
    >
      {mixed ? <Minus size={13} strokeWidth={3} /> : checked && <Check size={12} strokeWidth={3.5} />}
    </button>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-[18px] border-[1.5px] border-line bg-surface', className)}>{children}</div>
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[11px] font-bold tracking-[0.1em] text-muted uppercase', className)}>{children}</p>
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-bold">
      {children}
    </label>
  )
}

export const inputClass =
  'w-full rounded-xl border-[1.5px] border-ink bg-bg px-3 text-[14px] outline-none placeholder:text-muted focus:ring-2 focus:ring-action/40'

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T | null; onChange: (value: T) => void }) {
  return (
    <div className="flex gap-1 rounded-xl bg-sunk p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn('h-[34px] flex-1 rounded-[9px] text-[13px] font-bold', o.value === value ? 'bg-ink text-on-action' : 'text-ink hover:bg-surface/60')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-[30px] items-center gap-1.5 rounded-full border-[1.5px] px-3 text-[13px] font-bold',
        on ? 'border-ink bg-ink text-on-action' : 'border-line bg-surface text-ink',
      )}
    >
      {on && '✓'} {children}
    </button>
  )
}

/** A centred dialog over a scrim; Escape or the round × closes it. */
export function Dialog({ title, onClose, children, footer, width = 560 }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    ref.current?.querySelector<HTMLElement>('input, textarea, button')?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-label={title} style={{ width }} className="flex max-h-full flex-col gap-4 overflow-auto rounded-3xl border-2 border-ink bg-bg p-6 shadow-lift">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-[22px] leading-tight">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="grid size-9 shrink-0 place-items-center rounded-full border-[1.5px] border-ink bg-surface">
            <X size={17} />
          </button>
        </div>
        {children}
        {footer && <div className="flex justify-end gap-2.5 pt-1">{footer}</div>}
      </div>
    </div>
  )
}

/**
 * The olla sello, Tabooki's logo: docs/design/brand/sello.svg as it is (copied to public/logo.svg).
 * `size` is the square without the hard shadow drawn into the file, as in the app's Sello.
 */
export function Sello({ size = 30 }: { size?: number }) {
  const box = (size * 262.4) / 256
  return <img src="/logo.svg" alt="Tabooki" width={box} height={box} className="shrink-0" />
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null
  return <p className="rounded-xl bg-tint px-3 py-2 text-[13px] font-bold">{error instanceof Error ? error.message : 'Algo ha fallado.'}</p>
}


/** Where a link is from. Lucide has no brand marks any more: Instagram and YouTube are drawn here. */
export function PlatformIcon({ platform, size = 16 }: { platform: string; size?: number }) {
  const props = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, className: 'shrink-0 text-muted' }
  if (platform === 'instagram')
    return (
      <svg {...props} aria-label="Instagram">
        <rect x="2" y="2" width="20" height="20" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <path d="M17.5 6.5h.01" />
      </svg>
    )
  if (platform === 'youtube')
    return (
      <svg {...props} aria-label="YouTube">
        <rect x="2" y="5" width="20" height="14" rx="4" />
        <path d="m10 9 5 3-5 3z" />
      </svg>
    )
  const Icon = platform === 'tiktok' ? Music2 : Globe
  return <Icon size={size} className="shrink-0 text-muted" />
}

/**
 * A recipe's photo or a pack's cover, with the placeholder when there is none or it doesn't load
 * (platforms' image links expire).
 */
export function Thumb({ src, className, iconSize = 18 }: { src: string | null | undefined; className: string; iconSize?: number }) {
  const [failed, setFailed] = useState<string | null>(null)
  const url = media(src)
  if (!url || failed === url)
    return (
      <span className={cn('grid shrink-0 place-items-center bg-sunk text-muted', className.replace(/border\S*/g, ''))}>
        <ImageOff size={iconSize} />
      </span>
    )
  return <img src={url} alt="" onError={() => setFailed(url)} className={cn('shrink-0 object-cover', className)} />
}
