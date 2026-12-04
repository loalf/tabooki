import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useCosts } from '@/api/admin'
import { PageHeader } from '@/components/Layout'
import { Button, Card, PlatformIcon } from '@/components/ui'
import { usd } from '@/lib/format'

const monthOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
const shift = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number)
  return monthOf(new Date(y, m - 1 + by, 1))
}
const label = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  const text = new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** BO · Costes: what the packs' AI calls cost, by pack. Households' own are on their screen in the app. */
export function CostsPage() {
  const [thisMonth] = useState(() => monthOf(new Date()))
  const [month, setMonth] = useState(thisMonth)
  const costs = useCosts(month)
  const c = costs.data
  const max = Math.max(0, ...(c?.packs ?? []).map((p) => p.total))
  const diff = c ? c.total - c.previousMonth : 0

  return (
    <div className="flex flex-col gap-6 px-10 py-7">
      <PageHeader
        title="Costes de IA"
        sub="Lo que cuestan las extracciones y traducciones de los packs."
        actions={
          <div className="flex items-center gap-1">
            <Button kind="ghost" aria-label="Mes anterior" onClick={() => setMonth(shift(month, -1))}>
              <ChevronLeft size={16} />
            </Button>
            <span className="w-40 text-center text-[15px] font-bold">{label(month)}</span>
            <Button kind="ghost" aria-label="Mes siguiente" disabled={month >= thisMonth} onClick={() => setMonth(shift(month, 1))}>
              <ChevronRight size={16} />
            </Button>
          </div>
        }
      />
      {costs.isPending && <p className="text-sm text-muted">Cargando…</p>}
      {c && (
        <>
          <div className="grid grid-cols-4 gap-4">
            <Kpi value={usd(c.total)} label={`este mes · ${usd(Math.abs(diff))} ${diff >= 0 ? 'más' : 'menos'} que el anterior`} />
            <Kpi value={String(c.extractions)} label={`extracciones · ${c.failed} ${c.failed === 1 ? 'fallida' : 'fallidas'}`} />
            <Kpi value={usd(c.perRecipe)} label="por receta, de media" />
            <Kpi value={usd(c.allTime)} label="desde el principio" />
          </div>

          <Card className="overflow-hidden">
            <div className="grid h-10 grid-cols-[minmax(0,1fr)_120px_90px_90px_110px_220px] items-center gap-4 border-b border-line px-4 text-[11px] font-bold tracking-[0.1em] text-muted">
              <span>PACK</span>
              <span>EXTRACCIONES</span>
              <span>TEXTO</span>
              <span>VÍDEO</span>
              <span>TRADUCCIÓN</span>
              <span>TOTAL</span>
            </div>
            {c.packs.length === 0 && <p className="p-5 text-sm text-muted">Ningún gasto este mes.</p>}
            {c.packs.map((p) => (
              <div key={p.id} className="grid h-[52px] grid-cols-[minmax(0,1fr)_120px_90px_90px_110px_220px] items-center gap-4 border-b border-line px-4 text-sm">
                <span className="truncate font-bold">{p.title}</span>
                <span>{p.extractions}</span>
                <span>{usd(p.text)}</span>
                <span>{usd(p.video)}</span>
                <span>{usd(p.translation)}</span>
                <span className="flex items-center gap-2.5 font-bold">
                  <span className="h-2.5 rounded-full bg-paprika" style={{ width: max > 0 ? Math.max(8, (p.total / max) * 120) : 0 }} />
                  {usd(p.total)}
                </span>
              </div>
            ))}
            {c.packs.length > 0 && (
              <div className="grid h-[52px] grid-cols-[minmax(0,1fr)_120px_90px_90px_110px_220px] items-center gap-4 bg-sunk px-4 text-sm font-bold">
                <span>Total</span>
                <span>{c.extractions}</span>
                <span>{usd(c.packs.reduce((s, p) => s + p.text, 0))}</span>
                <span>{usd(c.packs.reduce((s, p) => s + p.video, 0))}</span>
                <span>{usd(c.packs.reduce((s, p) => s + p.translation, 0))}</span>
                <span>{usd(c.total)}</span>
              </div>
            )}
          </Card>

          {c.failures.length > 0 && (
            <Card className="flex flex-col gap-2.5 p-4">
              <p className="text-sm font-bold">Sin receta este mes · lo que llegaron a gastar</p>
              {c.failures.map((f) => (
                <div key={f.url} className="flex h-7 items-center gap-2.5 text-[13px]">
                  <PlatformIcon platform={f.platform} />
                  <a href={f.url} target="_blank" rel="noreferrer" className="w-80 truncate font-bold">
                    {f.url.replace(/^https?:\/\/(www\.)?/, '')}
                  </a>
                  <span className="min-w-0 flex-1 truncate text-muted">
                    {f.pack} · {f.message ?? 'no salió ninguna receta'}
                  </span>
                  <span className="font-bold">{usd(f.cost)}</span>
                </div>
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  )
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <Card className="flex flex-col gap-0.5 p-4">
      <span className="text-[26px] leading-tight font-bold">{value}</span>
      <span className="text-[13px] text-muted">{label}</span>
    </Card>
  )
}
