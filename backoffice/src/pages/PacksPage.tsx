import { ChevronRight, GripVertical, Plus, Upload } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { type Pack, useCreatePack, useImportPack, useOrderPacks, usePacks } from '@/api/admin'
import { Alert, FileBox, Note, OtherPacks, Outcomes, Skipped } from '@/components/bundles'
import { importOutcomes, useBundlePicker } from '@/lib/bundles'
import { PageHeader } from '@/components/Layout'
import { Button, Card, Dialog, ErrorNote, inputClass, Label, Segmented, StatePill, Thumb } from '@/components/ui'
import { cn } from '@/lib/cn'

const COLUMNS = 'grid grid-cols-[16px_minmax(0,1fr)_64px_72px_64px_150px_112px_16px] items-center gap-4 px-4'

/** BO · Packs: every pack, in the order the app lists them (drag a row to move it). */
export function PacksPage() {
  const packs = usePacks()
  const order = useOrderPacks()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [bundle, setBundle] = useState<File | null>(null)
  const picker = useBundlePicker(setBundle)
  const [dragged, setDragged] = useState<string | null>(null)

  const list = packs.data ?? []
  const counts = {
    published: list.filter((p) => p.status === 'published').length,
    draft: list.filter((p) => p.status === 'draft').length,
    retired: list.filter((p) => p.status === 'retired').length,
  }

  const drop = (target: string) => {
    if (!dragged || dragged === target) return
    const ids = list.map((p) => p.id).filter((id) => id !== dragged)
    ids.splice(ids.indexOf(target), 0, dragged)
    order.mutate(ids)
    setDragged(null)
  }

  return (
    <div className="flex flex-col gap-6 px-10 py-7">
      <PageHeader
        title="Packs"
        sub={`${counts.published} publicados · ${counts.draft} ${counts.draft === 1 ? 'borrador' : 'borradores'} · ${counts.retired} ${counts.retired === 1 ? 'retirado' : 'retirados'}`}
        actions={
          <>
            <Button icon={<Upload size={16} />} onClick={picker.open}>
              Importar pack
            </Button>
            <Button kind="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>
              Nuevo pack
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        <div className={cn(COLUMNS, 'h-10 border-b border-line text-[11px] font-bold tracking-[0.1em] text-muted')}>
          <span />
          <span>PACK</span>
          <span>IDIOMA</span>
          <span>RECETAS</span>
          <span>CASAS</span>
          <span>SIN PUBLICAR</span>
          <span>ESTADO</span>
          <span />
        </div>
        {packs.isPending && <p className="p-6 text-sm text-muted">Cargando…</p>}
        {list.length === 0 && !packs.isPending && <p className="p-6 text-sm text-muted">Aún no hay packs. Crea el primero.</p>}
        {list.map((pack, i) => (
          <PackRow
            key={pack.id}
            pack={pack}
            last={i === list.length - 1}
            dragging={dragged === pack.id}
            onOpen={() => navigate(`/packs/${pack.id}`)}
            onDragStart={() => setDragged(pack.id)}
            onDrop={() => drop(pack.id)}
          />
        ))}
      </Card>
      <p className="flex items-center gap-1.5 text-[13px] text-muted">
        <GripVertical size={16} /> Arrastra las filas para cambiar el orden en que salen en la app. Los retirados no salen.
      </p>

      {creating && <NewPack onClose={() => setCreating(false)} onCreated={(id) => navigate(`/packs/${id}`)} />}
      {picker.element}
      {bundle && <ImportPack file={bundle} onChange={picker.open} onClose={() => setBundle(null)} onOpen={(id) => navigate(`/packs/${id}`)} />}
    </div>
  )
}

function PackRow({ pack, last, dragging, onOpen, onDragStart, onDrop }: { pack: Pack; last: boolean; dragging: boolean; onOpen: () => void; onDragStart: () => void; onDrop: () => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      onDragStart={onDragStart}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      className={cn(COLUMNS, 'h-[72px] hover:bg-bg', !last && 'border-b border-line', pack.status === 'retired' && 'opacity-55', dragging && 'opacity-40')}
    >
      <GripVertical size={16} className="cursor-grab text-muted" />
      <div className="flex min-w-0 items-center gap-3">
        <Thumb src={pack.cover} className="size-12 rounded-[10px] border-[1.5px] border-ink" />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold">{pack.title}</p>
          <p className="truncate text-[13px] text-muted">{pack.description || 'Sin descripción'}</p>
        </div>
      </div>
      <span className="text-sm font-bold">{pack.language.toUpperCase()}</span>
      <span className="text-sm font-bold">{pack.recipeCount}</span>
      <span className={cn('text-sm font-bold', pack.status !== 'published' && 'text-muted')}>{pack.status === 'published' ? pack.households : '—'}</span>
      <span className={cn('text-sm font-bold', pack.changes > 0 ? 'text-action' : 'text-muted')}>
        {pack.changes > 0 ? `${pack.changes} ${pack.changes === 1 ? 'cambio' : 'cambios'}` : '—'}
      </span>
      <span>
        <StatePill state={pack.status} pack />
      </span>
      <ChevronRight size={16} className="text-muted" />
    </div>
  )
}

function NewPack({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const create = useCreatePack()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [language, setLanguage] = useState<'es' | 'en'>('es')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    create.mutate({ title: title.trim(), description: description.trim(), language }, { onSuccess: (pack) => onCreated(pack.id) })
  }

  return (
    <Dialog
      title="Nuevo pack"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button kind="primary" type="submit" form="new-pack" disabled={!title.trim() || create.isPending}>
            Crear el borrador
          </Button>
        </>
      }
    >
      <form id="new-pack" onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <Label htmlFor="title">Título</Label>
          <input id="title" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} className={`${inputClass} h-[42px]`} placeholder="Cenas rápidas" />
        </div>
        <div>
          <Label htmlFor="description">Descripción</Label>
          <textarea id="description" value={description} maxLength={300} rows={3} onChange={(e) => setDescription(e.target.value)} className={`${inputClass} py-2.5`} />
        </div>
        <div>
          <Label>Idioma</Label>
          <Segmented options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'Inglés' }]} value={language} onChange={setLanguage} />
        </div>
        <ErrorNote error={create.error} />
      </form>
    </Dialog>
  )
}

/** BO · Importar pack: a bundle as a new draft pack, then what it made (or why nothing). */
function ImportPack({ file, onChange, onClose, onOpen }: { file: File; onChange: () => void; onClose: () => void; onOpen: (id: string) => void }) {
  const importPack = useImportPack()
  const { reset } = importPack
  // Another file chosen: start again.
  useEffect(() => reset(), [file, reset])
  const result = importPack.data

  if (result) {
    return (
      <Dialog
        title="Pack importado"
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose}>Cerrar</Button>
            <Button kind="primary" onClick={() => onOpen(result.pack.id)}>
              Abrir el pack
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{result.pack.title} está en Packs como borrador, al final de la lista.</p>
        <Outcomes rows={importOutcomes(result)} />
        <OtherPacks result={result} />
        <Skipped result={result} />
      </Dialog>
    )
  }

  return (
    <Dialog
      title="Importar pack"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          {importPack.isError ? (
            <Button icon={<Upload size={16} />} onClick={onChange}>
              Elegir otro archivo
            </Button>
          ) : (
            <Button kind="primary" icon={<Upload size={16} />} disabled={importPack.isPending} onClick={() => importPack.mutate(file)}>
              {importPack.isPending ? 'Importando…' : 'Importar'}
            </Button>
          )}
        </>
      }
    >
      <p className="text-sm text-muted">
        Un pack exportado desde tabooki (.tabooki-pack.zip). Entra como borrador, con cada receta revisada o por revisar como estaba: no se extrae ni se traduce nada otra vez.
      </p>
      <FileBox file={file} error={importPack.isError} onChange={onChange} disabled={importPack.isPending} />
      {importPack.isError ? (
        <Alert title="No se ha importado nada">{importPack.error.message}</Alert>
      ) : (
        <Note>Las casas no lo ven hasta que lo publiques.</Note>
      )}
    </Dialog>
  )
}
