import { ArrowUpRight, Check, Info } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { type Report, useReports, useResolveReport } from '@/api/admin'
import { PageHeader } from '@/components/Layout'
import { Button, Card, Segmented, Thumb } from '@/components/ui'

const KINDS: Record<string, string> = { amount: 'Una cantidad', ingredient: 'Un ingrediente', step: 'Un paso', photo: 'La foto', other: 'Otra cosa' }

function ago(date: string) {
  const days = Math.floor((Date.now() - new Date(date).getTime()) / 86_400_000)
  if (days < 1) {
    const hours = Math.floor((Date.now() - new Date(date).getTime()) / 3_600_000)
    return hours < 1 ? 'hace un momento' : `hace ${hours} h`
  }
  return days === 1 ? 'ayer' : `hace ${days} días`
}

/** BO · Avisos: what households report from "Avisar de un error". */
export function ReportsPage() {
  const reports = useReports()
  const [tab, setTab] = useState<'open' | 'resolved'>('open')
  const all = reports.data ?? []
  const open = all.filter((r) => !r.resolvedAt)
  const resolved = all.filter((r) => r.resolvedAt)
  const shown = tab === 'open' ? open : resolved

  return (
    <div className="flex flex-col gap-6 px-10 py-7">
      <PageHeader
        title="Avisos"
        sub="Lo que las casas nos cuentan de las recetas de los packs."
        actions={
          <div className="w-80">
            <Segmented
              options={[
                { value: 'open', label: `Abiertos · ${open.length}` },
                { value: 'resolved', label: `Resueltos · ${resolved.length}` },
              ]}
              value={tab}
              onChange={setTab}
            />
          </div>
        }
      />
      {reports.isPending && <p className="text-sm text-muted">Cargando…</p>}
      {!reports.isPending && shown.length === 0 && (
        <Card className="p-8 text-center text-sm text-muted">{tab === 'open' ? 'Ningún aviso abierto. Todo en orden.' : 'Aún no se ha resuelto ninguno.'}</Card>
      )}
      <div className="flex flex-col gap-3">
        {shown.map((report) => (
          <ReportCard key={report.id} report={report} />
        ))}
      </div>
      {tab === 'open' && open.length > 0 && (
        <p className="flex items-center gap-1.5 text-[13px] text-muted">
          <Info size={13} /> Resolver no avisa a la casa: la corrección le llega con el pack.
        </p>
      )}
    </div>
  )
}

function ReportCard({ report }: { report: Report }) {
  const resolve = useResolveReport()
  return (
    <Card className="flex items-center gap-4 p-4">
      <Thumb src={report.recipe.thumbnail} className="size-[72px] rounded-xl border-[1.5px] border-ink" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-bold">{report.recipe.title}</span>
          <span className="text-sm text-muted">· {report.pack.title}</span>
          <span className="rounded-full bg-sunk px-2.5 py-0.5 text-xs font-bold">{KINDS[report.kind] ?? report.kind}</span>
        </div>
        {report.text && <p className="mt-1.5 text-[15px] leading-snug">“{report.text}”</p>}
        <p className="mt-1.5 text-xs text-muted">
          {report.household}
          {report.reportedBy && ` (${report.reportedBy})`} · {report.createdAt && ago(report.createdAt)}
          {report.resolvedAt && ` · resuelto ${ago(report.resolvedAt)}`}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <Link to={`/recetas/${report.recipe.id}`}>
          <Button icon={<ArrowUpRight size={14} />}>Abrir receta</Button>
        </Link>
        {!report.resolvedAt && (
          <Button kind="primary" icon={<Check size={15} />} disabled={resolve.isPending} onClick={() => resolve.mutate(report.id)}>
            Resuelto
          </Button>
        )}
      </div>
    </Card>
  )
}
