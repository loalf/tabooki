import { useRef } from 'react'
import type { ImportResult } from '@/api/admin'

/** What the bundle dialogs show (components/bundles.tsx): a pack as one .tabooki-pack.zip. */

/** One kind of change a file makes, with the state it leaves the recipes in. */
export type Outcome = { key: string; title: string; sub?: string; state: string; label?: string }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** A hidden file input for bundles, and a function that opens it. */
export function useBundlePicker(onPick: (file: File) => void) {
  const input = useRef<HTMLInputElement>(null)
  const element = (
    <input
      ref={input}
      type="file"
      accept=".zip,application/zip"
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0]
        if (file) onPick(file)
        e.target.value = ''
      }}
    />
  )
  return { open: () => input.current?.click(), element }
}

/** A new pack from a file: its recipes by state. */
export function importOutcomes(result: ImportResult): Outcome[] {
  const states = (result.pack.recipes ?? []).map((r) => r.state)
  const count = (...wanted: string[]) => states.filter((s) => wanted.includes(s)).length
  const ready = count('ready')
  const review = count('review')
  const links = count('extracting', 'failed')
  const rows: (Outcome | false)[] = [
    ready > 0 && { key: 'ready', title: plural(ready, 'receta revisada', 'recetas revisadas'), sub: 'Se publican con el pack', state: 'ready' },
    review > 0 && { key: 'review', title: `${review} por revisar`, sub: 'Revísalas antes de publicar', state: 'review' },
    links > 0 && { key: 'links', title: plural(links, 'enlace sin receta', 'enlaces sin receta'), sub: links === 1 ? 'Se está extrayendo ahora' : 'Se están extrayendo ahora', state: 'extracting' },
  ]
  return rows.filter((row): row is Outcome => !!row)
}

/** A pack updated from a file: what waits for the next publish, and what didn't change. */
export function updateOutcomes(result: ImportResult): Outcome[] {
  const rows: (Outcome | false)[] = [
    result.added > 0 && { key: 'added', title: plural(result.added, 'receta nueva', 'recetas nuevas'), state: 'ready', label: 'Se añade' },
    result.updated > 0 && { key: 'updated', title: plural(result.updated, 'borrador sustituido', 'borradores sustituidos'), sub: 'Por la versión del archivo', state: 'draft', label: 'Sustituido' },
    result.corrected > 0 && { key: 'corrected', title: `${result.corrected} con cambios`, state: 'corrected' },
    result.retiring > 0 && { key: 'retiring', title: `${result.retiring} ${result.retiring === 1 ? 'sale' : 'salen'} del pack`, state: 'retiring' },
    result.extracting > 0 && { key: 'extracting', title: plural(result.extracting, 'enlace sin receta', 'enlaces sin receta'), sub: result.extracting === 1 ? 'Se está extrayendo ahora' : 'Se están extrayendo ahora', state: 'extracting' },
    result.unchanged > 0 && { key: 'unchanged', title: `${result.unchanged} sin cambios`, state: 'published' },
  ]
  return rows.filter((row): row is Outcome => !!row)
}

export function keptNote(result: ImportResult): string | null {
  if (result.kept === 0) return null
  return result.kept === 1 ? '1 borrador no estaba en el archivo y sigue en el pack.' : `${result.kept} borradores no estaban en el archivo y siguen en el pack.`
}
