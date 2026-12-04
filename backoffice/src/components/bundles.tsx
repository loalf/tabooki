import { Info, Package, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ImportResult } from '@/api/admin'
import { StatePill } from '@/components/ui'
import type { Outcome } from '@/lib/bundles'
import { cn } from '@/lib/cn'

/**
 * Pieces of the bundle dialogs (BO · Importar pack, BO · Actualizar desde archivo and their
 * results in the design): a pack as one .tabooki-pack.zip.
 */

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`
}

/** The chosen file, with Cambiar to choose another. */
export function FileBox({ file, error, onChange, disabled }: { file: File; error?: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 rounded-[14px] bg-surface px-3.5 py-3', error ? 'border-2 border-action' : 'border-[1.5px] border-ink')}>
      <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-tint text-action">
        <Package size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">{file.name}</p>
        <p className="text-xs text-muted">{size(file.size)}</p>
      </div>
      <button type="button" onClick={onChange} disabled={disabled} className="h-8 rounded-[10px] px-2.5 text-[13px] font-bold hover:bg-sunk disabled:opacity-50">
        Cambiar
      </button>
    </div>
  )
}

/** What a file did (or does), one row per kind, with its state. */
export function Outcomes({ rows }: { rows: Outcome[] }) {
  if (rows.length === 0) return null
  return (
    <div className="rounded-[14px] border-[1.5px] border-line bg-surface px-3.5">
      {rows.map((row, i) => (
        <div key={row.key} className={cn('flex min-h-14 items-center gap-3 py-2', i < rows.length - 1 && 'border-b border-line')}>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{row.title}</p>
            {row.sub && <p className="text-xs text-muted">{row.sub}</p>}
          </div>
          <StatePill state={row.state} label={row.label} />
        </div>
      ))}
    </div>
  )
}

export function Alert({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[14px] bg-tint px-3.5 py-3">
      <TriangleAlert size={17} className="mt-0.5 shrink-0 text-action" />
      <div className="min-w-0">
        <p className="text-sm font-bold">{title}</p>
        {children && <div className="text-[13px] leading-snug break-words text-muted">{children}</div>}
      </div>
    </div>
  )
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-[13px] text-muted">
      <Info size={13} className="mt-[3px] shrink-0" /> <span>{children}</span>
    </p>
  )
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Links another pack has too: a household with both would see those recipes twice. */
export function OtherPacks({ result }: { result: ImportResult }) {
  const others = result.inOtherPacks ?? []
  if (others.length === 0) return null
  const packs = [...new Set(others.map((o) => o.pack))]
  const names = packs.length === 1 ? packs[0] : `${packs.slice(0, -1).join(', ')} y ${packs[packs.length - 1]}`
  return (
    <Alert title={`${plural(others.length, 'enlace está', 'enlaces están')} también en ${names}`}>
      {packs.length === 1
        ? 'Una casa con los dos packs vería esas recetas dos veces. Quítalas de uno de los dos antes de publicar.'
        : 'Una casa con más de uno de esos packs vería esas recetas repetidas. Quítalas de todos menos uno antes de publicar.'}
    </Alert>
  )
}

/** Recipes of the file that weren't brought in, and why (in the server's words). */
export function Skipped({ result }: { result: ImportResult }) {
  const skipped = result.skipped ?? []
  if (skipped.length === 0) return null
  return (
    <Alert title={plural(skipped.length, 'enlace del archivo no ha entrado', 'enlaces del archivo no han entrado')}>
      <ul className="mt-0.5 flex flex-col gap-0.5">
        {skipped.map((s) => (
          <li key={s.url}>
            <span className="font-bold text-ink">{s.url.replace(/^https?:\/\/(www\.)?/, '')}</span>: {s.reason}
          </li>
        ))}
      </ul>
    </Alert>
  )
}
