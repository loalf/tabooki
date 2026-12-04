import { Check, Download, Ellipsis, Link2, Loader, Pencil, Plus, Search, TriangleAlert, Upload, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  exportUrl,
  type Pack,
  type PackRecipe,
  type RecipeState,
  useAddLinks,
  useDeleteRecipe,
  useDiscard,
  useExtractAgain,
  useMarkManyReady,
  useMarkReady,
  useOrderRecipes,
  usePack,
  usePublish,
  useRetirePack,
  useRetireRecipe,
  useUpdateFromFile,
  useUpdatePack,
  useUploadCover,
} from '@/api/admin'
import { Alert, FileBox, Note, OtherPacks, Outcomes, Skipped } from '@/components/bundles'
import { keptNote, type Outcome, updateOutcomes, useBundlePicker } from '@/lib/bundles'
import { PageHeader } from '@/components/Layout'
import { Button, Card, Checkbox, Dialog, ErrorNote, inputClass, Label, PlatformIcon, Segmented, StatePill, Thumb } from '@/components/ui'
import { cn } from '@/lib/cn'

/** BO · Pack: its details, its recipes and where each stands, and what the next publish sends. */
export function PackPage() {
  const { id = '' } = useParams()
  const pack = usePack(id)
  const [dialog, setDialog] = useState<'links' | 'publish' | 'retire' | null>(null)
  const [bundle, setBundle] = useState<File | null>(null)
  const picker = useBundlePicker(setBundle)

  if (pack.isPending) return <p className="p-10 text-sm text-muted">Cargando…</p>
  if (pack.isError) return <p className="p-10 text-sm text-muted">Este pack no existe.</p>
  const p = pack.data

  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex flex-1 flex-col gap-6 px-10 pt-7 pb-6">
        <PageHeader
          crumbs={<Link to="/">Packs</Link>}
          title={p.title}
          state={<StatePill state={p.status} pack />}
          actions={
            <>
              <Button kind="ghost" icon={<Download size={16} />} onClick={() => window.location.assign(exportUrl(p.id))}>
                Exportar
              </Button>
              {p.status !== 'retired' && (
                <>
                  <Button kind="ghost" icon={<Upload size={16} />} onClick={picker.open}>
                    Actualizar desde archivo
                  </Button>
                  <Button kind="danger" onClick={() => setDialog('retire')}>
                    Retirar pack
                  </Button>
                </>
              )}
            </>
          }
        />
        <div className="flex items-start gap-6">
          <Details key={`${p.title}\n${p.description}`} pack={p} />
          <Recipes pack={p} onAddLinks={() => setDialog('links')} />
        </div>
      </div>
      {p.changes > 0 && <PublishBar pack={p} onPublish={() => setDialog('publish')} />}

      {dialog === 'links' && <AddLinks pack={p} onClose={() => setDialog(null)} />}
      {dialog === 'publish' && <Publish pack={p} onClose={() => setDialog(null)} />}
      {dialog === 'retire' && <RetirePack pack={p} onClose={() => setDialog(null)} />}
      {picker.element}
      {bundle && <UpdateFromFile pack={p} file={bundle} onChange={picker.open} onClose={() => setBundle(null)} />}
    </div>
  )
}

// —— Details ————————————————————————————————————————————————

function Details({ pack }: { pack: Pack }) {
  const update = useUpdatePack(pack.id)
  const cover = useUploadCover(pack.id)
  const file = useRef<HTMLInputElement>(null)
  // Reset by the parent's key when the saved title or description change.
  const [title, setTitle] = useState(pack.title)
  const [description, setDescription] = useState(pack.description)
  const dirty = title.trim() !== pack.title || description.trim() !== pack.description

  return (
    <Card className="flex w-[340px] shrink-0 flex-col gap-3.5 p-4">
      <div className="relative h-[172px] overflow-hidden rounded-[14px] border-[1.5px] border-ink bg-sunk">
        <Thumb src={pack.cover} className="size-full" iconSize={28} />
        <button
          type="button"
          onClick={() => file.current?.click()}
          disabled={cover.isPending}
          className="absolute right-2.5 bottom-2.5 flex h-8 items-center gap-1.5 rounded-[10px] border-[1.5px] border-ink bg-surface px-2.5 text-[13px] font-bold"
        >
          <Pencil size={14} /> {cover.isPending ? 'Subiendo…' : pack.cover ? 'Cambiar portada' : 'Poner portada'}
        </button>
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) cover.mutate(f)
            e.target.value = ''
          }}
        />
      </div>
      <ErrorNote error={cover.error} />
      <div>
        <Label htmlFor="pack-title">Título</Label>
        <input id="pack-title" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} className={`${inputClass} h-[42px]`} />
      </div>
      <div>
        <Label htmlFor="pack-description">Descripción</Label>
        <textarea id="pack-description" value={description} maxLength={300} rows={3} onChange={(e) => setDescription(e.target.value)} className={`${inputClass} py-2.5`} />
      </div>
      {dirty && (
        <div className="flex justify-end gap-2">
          <Button
            kind="ghost"
            onClick={() => {
              setTitle(pack.title)
              setDescription(pack.description)
            }}
          >
            Deshacer
          </Button>
          <Button kind="primary" disabled={!title.trim() || update.isPending} onClick={() => update.mutate({ title: title.trim(), description: description.trim() })}>
            Guardar
          </Button>
        </div>
      )}
      <ErrorNote error={update.error} />
      <div>
        <Label>Idioma</Label>
        <Segmented
          options={[
            { value: 'es', label: 'Español' },
            { value: 'en', label: 'Inglés' },
          ]}
          value={pack.language}
          onChange={(language) => update.mutate({ language })}
        />
      </div>
      <div className="flex flex-col gap-1 pt-0.5">
        <p className="flex items-center gap-1.5 text-[13px] font-bold">
          <Users size={15} /> {pack.households} {pack.households === 1 ? 'casa lo tiene' : 'casas lo tienen'}
        </p>
        <p className="text-xs text-muted">{pack.publishedAt ? `Última publicación: ${new Date(pack.publishedAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Aún sin publicar'}</p>
      </div>
    </Card>
  )
}

// —— Recipes ————————————————————————————————————————————————

const ROW = 'grid grid-cols-[16px_18px_minmax(0,1fr)_170px_90px_112px_28px] items-center gap-3 px-4'

function Recipes({ pack, onAddLinks }: { pack: Pack; onAddLinks: () => void }) {
  const [query, setQuery] = useState('')
  const [dragged, setDragged] = useState<string | null>(null)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const order = useOrderRecipes(pack.id)
  const markReady = useMarkManyReady(pack.id)
  const recipes = pack.recipes ?? []
  const q = query.trim().toLowerCase()
  const shown = q ? recipes.filter((r) => r.title.toLowerCase().includes(q) || (r.author ?? '').toLowerCase().includes(q)) : recipes

  // BO · Marcar como listas: only recipes waiting for review are picked, and only while they wait.
  const inReview = recipes.filter((r) => r.state === 'review')
  const chosen = inReview.filter((r) => picked.has(r.id)).map((r) => r.id)
  const shownInReview = shown.filter((r) => r.state === 'review')
  const allShownPicked = shownInReview.length > 0 && shownInReview.every((r) => picked.has(r.id))
  const toggle = (id: string) =>
    setPicked((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const toggleAll = () =>
    setPicked((now) => {
      const next = new Set(now)
      for (const r of shownInReview) {
        if (allShownPicked) next.delete(r.id)
        else next.add(r.id)
      }
      return next
    })

  const drop = (target: string) => {
    if (!dragged || dragged === target || query) return
    const ids = recipes.map((r) => r.id).filter((id) => id !== dragged)
    ids.splice(ids.indexOf(target), 0, dragged)
    order.mutate(ids)
    setDragged(null)
  }

  return (
    <Card className="min-w-0 flex-1 overflow-visible">
      {chosen.length > 0 ? (
        <div className="flex h-16 items-center gap-3 px-4">
          <h2 className="flex-1 text-[17px] font-bold">
            {chosen.length} de {inReview.length} por revisar {chosen.length === 1 ? 'seleccionada' : 'seleccionadas'}
          </h2>
          {markReady.error && <ErrorNote error={markReady.error} />}
          <Button kind="ghost" onClick={() => setPicked(new Set())}>
            Quitar selección
          </Button>
          <Button kind="primary" icon={<Check size={16} />} disabled={markReady.isPending} onClick={() => markReady.mutate(chosen, { onSuccess: () => setPicked(new Set()) })}>
            {markReady.isPending ? 'Marcando…' : `Marcar ${chosen.length} como ${chosen.length === 1 ? 'lista' : 'listas'}`}
          </Button>
        </div>
      ) : (
        <div className="flex h-16 items-center gap-3 px-4">
          <h2 className="flex-1 text-[17px] font-bold">Recetas · {recipes.length}</h2>
          <label className="flex h-10 w-[220px] items-center gap-2 rounded-xl border-[1.5px] border-line bg-bg px-3">
            <Search size={17} className="text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar en el pack" className="w-full bg-transparent text-sm outline-none placeholder:text-muted" />
          </label>
          <Button icon={<Link2 size={16} />} onClick={onAddLinks}>
            Añadir enlaces
          </Button>
        </div>
      )}
      <div className={cn(ROW, 'h-[34px] bg-bg text-[11px] font-bold tracking-[0.1em] text-muted')}>
        <span />
        <span className="flex">
          {shownInReview.length > 0 && (
            <Checkbox
              checked={allShownPicked}
              mixed={!allShownPicked && shownInReview.some((r) => picked.has(r.id))}
              onChange={toggleAll}
              label={allShownPicked ? 'No seleccionar ninguna' : 'Seleccionar todas las que están por revisar'}
            />
          )}
        </span>
        <span>RECETA</span>
        <span>ORIGEN</span>
        <span>MIN · KCAL</span>
        <span>ESTADO</span>
        <span />
      </div>
      {recipes.length === 0 && (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <p className="text-[15px] font-bold">Este pack aún no tiene recetas</p>
          <p className="max-w-sm text-sm text-muted">Pega enlaces de recetas: pasan por la misma extracción que en la app y luego los revisas aquí.</p>
          <Button kind="primary" icon={<Plus size={16} />} onClick={onAddLinks}>
            Añadir enlaces
          </Button>
        </div>
      )}
      {shown.map((recipe, i) => (
        <RecipeRow
          key={recipe.id}
          recipe={recipe}
          packId={pack.id}
          last={i === shown.length - 1}
          dragging={dragged === recipe.id}
          picked={picked.has(recipe.id)}
          onPick={() => toggle(recipe.id)}
          onDragStart={() => setDragged(recipe.id)}
          onDrop={() => drop(recipe.id)}
        />
      ))}
    </Card>
  )
}

function RecipeRow({
  recipe,
  packId,
  last,
  dragging,
  picked,
  onPick,
  onDragStart,
  onDrop,
}: {
  recipe: PackRecipe
  packId: string
  last: boolean
  dragging: boolean
  picked: boolean
  onPick: () => void
  onDragStart: () => void
  onDrop: () => void
}) {
  const navigate = useNavigate()
  const opens = recipe.recipeId && recipe.state !== 'extracting'
  const open = () => opens && navigate(`/recetas/${recipe.recipeId}`)
  const minutes = recipe.totalMinutes ?? null
  const kcal = recipe.kcal ?? null

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      className={cn(ROW, 'h-[58px]', !last && 'border-b border-line', dragging && 'opacity-40', opens && 'hover:bg-bg')}
    >
      <span className="cursor-grab text-muted">⠿</span>
      <span className="flex">{recipe.state === 'review' && <Checkbox checked={picked} onChange={onPick} label={`Seleccionar ${recipe.title}`} />}</span>
      <button type="button" onClick={open} disabled={!opens} className="flex min-w-0 items-center gap-3 text-left">
        {recipe.state === 'extracting' ? (
          <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-sunk text-muted">
            <Loader size={17} className="animate-spin" />
          </span>
        ) : (
          <Thumb src={recipe.thumbnail} className="size-10 rounded-[10px] border-[1.5px] border-ink" iconSize={16} />
        )}
        <span className="min-w-0">
          <span className={cn('block truncate text-sm font-bold', recipe.state === 'extracting' && 'text-muted')}>{recipe.title}</span>
          {recipe.state === 'failed' && recipe.message && <span className="block truncate text-xs text-action">{recipe.message}</span>}
        </span>
      </button>
      <a href={recipe.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <PlatformIcon platform={recipe.platform} />
        <span className="truncate">{recipe.author ?? new URL(recipe.url).hostname}</span>
      </a>
      <span className={cn('text-[13px]', minutes == null && kcal == null && 'text-muted')}>{minutes == null && kcal == null ? '—' : `${minutes ?? '—'} · ${kcal ?? '—'}`}</span>
      <span>
        <StatePill state={recipe.state} />
      </span>
      <RowMenu recipe={recipe} packId={packId} />
    </div>
  )
}

/** The ⋯ of a recipe row: what can be done with it where it stands. */
function RowMenu({ recipe, packId }: { recipe: PackRecipe; packId: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const ready = useMarkReady()
  const extract = useExtractAgain()
  const retire = useRetireRecipe()
  const remove = useDeleteRecipe(packId)
  const navigate = useNavigate()
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  const state = recipe.state as RecipeState
  const items: { label: string; danger?: boolean; run: () => void }[] = []
  if (recipe.recipeId && state !== 'extracting') items.push({ label: state === 'review' ? 'Revisar' : 'Abrir', run: () => navigate(`/recetas/${recipe.recipeId}`) })
  if (state === 'review') items.push({ label: 'Marcar como lista', run: () => ready.mutate(recipe.id) })
  if (state === 'review' || state === 'ready' || state === 'failed') items.push({ label: 'Extraer de nuevo', run: () => extract.mutate(recipe.id) })
  if (state === 'published' || state === 'corrected') items.push({ label: 'Retirar en la próxima publicación', danger: true, run: () => retire.mutate({ packRecipe: recipe.id, retire: true }) })
  if (state === 'retiring') items.push({ label: 'Mantenerla', run: () => retire.mutate({ packRecipe: recipe.id, retire: false }) })
  if (state === 'review' || state === 'ready' || state === 'failed' || state === 'extracting') items.push({ label: 'Quitar del pack', danger: true, run: () => remove.mutate(recipe.id) })
  const error = ready.error ?? extract.error ?? retire.error ?? remove.error

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="Más acciones" onClick={() => setOpen((o) => !o)} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-sunk hover:text-ink">
        <Ellipsis size={16} />
      </button>
      {open && (
        <div className="absolute top-8 right-0 z-20 flex w-64 flex-col rounded-[14px] border-[1.5px] border-ink bg-surface py-1.5 shadow-press">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                item.run()
                setOpen(false)
              }}
              className={cn('px-3.5 py-2 text-left text-sm font-bold hover:bg-sunk', item.danger && 'text-action')}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {error && <p className="absolute top-8 right-0 z-10 w-64 rounded-xl bg-tint px-3 py-2 text-xs font-bold">{error.message}</p>}
    </div>
  )
}

// —— Publishing ——————————————————————————————————————————————

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** "la casa que lo tiene", "las 37 casas que lo tienen". */
const theHouseholds = (n: number) => (n === 1 ? 'la casa que lo tiene' : `las ${n} casas que lo tienen`)

function summary(pack: Pack) {
  const pending = pack.pending
  const parts = [
    pending?.ready ? plural(pending.ready, 'nueva', 'nuevas') : null,
    pending?.corrected ? plural(pending.corrected, 'corregida', 'corregidas') : null,
    pending?.retiring ? plural(pending.retiring, 'se retira', 'se retiran') : null,
  ].filter(Boolean)
  return parts.join(' · ')
}

function PublishBar({ pack, onPublish }: { pack: Pack; onPublish: () => void }) {
  const discard = useDiscard(pack.id)
  const inReview = pack.pending?.inReview ?? 0
  return (
    <div className="sticky bottom-0 flex h-[76px] items-center gap-4 border-t-2 border-ink bg-surface px-10">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold">{plural(pack.changes, 'cambio sin publicar', 'cambios sin publicar')}</p>
        <p className="truncate text-[13px] text-muted">
          {summary(pack)}
          {pack.status === 'published' && ` · llegan a ${plural(pack.households, 'casa', 'casas')} al publicar`}
          {inReview > 0 && `. ${plural(inReview, 'receta sigue', 'recetas siguen')} por revisar.`}
        </p>
      </div>
      <Button kind="ghost" disabled={discard.isPending} onClick={() => discard.mutate()}>
        Descartar
      </Button>
      <Button kind="primary" icon={<Check size={16} />} onClick={onPublish}>
        Publicar
      </Button>
    </div>
  )
}

const WHAT_HAPPENS: Partial<Record<RecipeState, string>> = {
  ready: 'Entra en sus recetarios',
  corrected: 'Ven la versión corregida',
  retiring: 'Sale de sus recetarios',
}

function Publish({ pack, onClose }: { pack: Pack; onClose: () => void }) {
  const publish = usePublish(pack.id)
  const changes = (pack.recipes ?? []).filter((r) => r.state in WHAT_HAPPENS)
  const planned = pack.pending?.planned ?? []
  const inReview = (pack.recipes ?? []).filter((r) => r.state === 'review')

  return (
    <Dialog
      title={`¿Publicar ${pack.title}?`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button kind="primary" icon={<Check size={16} />} disabled={publish.isPending} onClick={() => publish.mutate(undefined, { onSuccess: onClose })}>
            Publicar {plural(changes.length, 'cambio', 'cambios')}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">
        {pack.status === 'published'
          ? pack.households > 0
            ? `Los cambios llegan ya a ${theHouseholds(pack.households)}.`
            : 'Aún no lo tiene ninguna casa.'
          : 'Las casas podrán verlo y añadirlo desde la app.'}
      </p>
      <div className="flex flex-col rounded-[14px] border-[1.5px] border-line bg-surface px-3.5">
        {changes.map((r, i) => (
          <div key={r.id} className={cn('flex h-[60px] items-center gap-3', i < changes.length - 1 && 'border-b border-line')}>
            <Thumb src={r.thumbnail} className="size-9 rounded-[9px] border-[1.5px] border-ink" iconSize={14} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{r.title}</p>
              <p className="text-xs text-muted">{WHAT_HAPPENS[r.state as RecipeState]}</p>
            </div>
            <StatePill state={r.state} />
          </div>
        ))}
      </div>
      {planned.map((p) => (
        <div key={p.recipe} className="flex gap-2.5 rounded-[14px] bg-tint px-3.5 py-3">
          <TriangleAlert size={17} className="mt-0.5 shrink-0 text-action" />
          <div>
            <p className="text-sm font-bold">
              {p.title} está en el menú de {plural(p.households, 'casa', 'casas')}, de hoy en adelante
            </p>
            <p className="text-[13px] text-muted">Se quita de esas comidas y pueden elegir otra. Las semanas pasadas no cambian.</p>
          </div>
        </div>
      ))}
      {inReview.length > 0 && (
        <p className="text-[13px] text-muted">
          {inReview.map((r) => r.title).join(', ')} {inReview.length === 1 ? 'está' : 'están'} por revisar y no se {inReview.length === 1 ? 'publica' : 'publican'} todavía.
        </p>
      )}
      <ErrorNote error={publish.error} />
    </Dialog>
  )
}

function RetirePack({ pack, onClose }: { pack: Pack; onClose: () => void }) {
  const retire = useRetirePack(pack.id)
  return (
    <Dialog
      title={`¿Retirar ${pack.title}?`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button kind="primary" disabled={retire.isPending} onClick={() => retire.mutate(undefined, { onSuccess: onClose })}>
            Retirar el pack
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">
        Sus recetas salen de {pack.households > 0 ? theHouseholds(pack.households) : 'todos los recetarios'} y de sus menús de hoy en adelante. Las semanas pasadas no cambian. No se puede deshacer.
      </p>
      <ErrorNote error={retire.error} />
    </Dialog>
  )
}

// —— Adding links ————————————————————————————————————————————

const roughly = (url: string) => url.trim().replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase()

function platformOf(url: string) {
  const host = roughly(url)
  return host.startsWith('instagram.') ? 'instagram' : host.startsWith('youtu') ? 'youtube' : host.startsWith('tiktok.') ? 'tiktok' : 'web'
}

function AddLinks({ pack, onClose }: { pack: Pack; onClose: () => void }) {
  const add = useAddLinks(pack.id)
  const [text, setText] = useState('')
  const lines = [...new Set(text.split(/\s+/).map((l) => l.trim()).filter(Boolean))]
  const known = new Map((pack.recipes ?? []).map((r) => [roughly(r.url), r.title]))
  const fresh = lines.filter((l) => !known.has(roughly(l)))
  const result = add.data

  if (result) {
    return (
      <Dialog title="Añadir enlaces" onClose={onClose} footer={<Button kind="primary" onClick={onClose}>Hecho</Button>}>
        <p className="text-sm">
          {result.added.length > 0 ? `${plural(result.added.length, 'enlace se está extrayendo', 'enlaces se están extrayendo')}. Salen en la lista en cuanto estén.` : 'No se ha añadido ningún enlace.'}
        </p>
        {result.already.length > 0 && <p className="text-[13px] text-muted">Ya estaban en el pack: {result.already.join(', ')}</p>}
        {result.invalid.length > 0 && <p className="text-[13px] text-action">No son enlaces: {result.invalid.join(', ')}</p>}
      </Dialog>
    )
  }

  return (
    <Dialog
      title="Añadir enlaces"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button kind="primary" icon={<Plus size={16} />} disabled={fresh.length === 0 || add.isPending} onClick={() => add.mutate(fresh)}>
            Añadir {plural(fresh.length, 'enlace', 'enlaces')}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">Uno por línea. Pasan por la misma extracción que en la app y después los revisas aquí, antes de publicar.</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        placeholder="https://www.instagram.com/reel/…"
        className={`${inputClass} rounded-[14px] py-3 leading-relaxed`}
      />
      {lines.length > 0 && (
        <div className="flex flex-col gap-2">
          {lines.map((line) => {
            const already = known.get(roughly(line))
            return (
              <div key={line} className="flex h-8 items-center gap-2.5">
                <PlatformIcon platform={platformOf(line)} />
                <span className="min-w-0 flex-1 truncate text-[13px]">{line.replace(/^https?:\/\/(www\.)?/, '')}</span>
                <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold', already ? 'bg-tint' : 'bg-sunk')}>{already ? `Ya está: ${already}` : 'Nuevo'}</span>
              </div>
            )
          })}
        </div>
      )}
      <ErrorNote error={add.error} />
    </Dialog>
  )
}

// —— Updating from a file ——————————————————————————————————————

/** What a file does to the pack (PackImporter::update()), before it is chosen. */
const RULES: Outcome[] = [
  { key: 'new', title: 'Enlaces nuevos', sub: 'Entran revisados o por revisar, como vengan', state: 'ready', label: 'Se añade' },
  { key: 'changed', title: 'Publicadas con cambios', sub: 'Los cambios esperan a la publicación', state: 'corrected' },
  { key: 'gone', title: 'Publicadas que no están', sub: 'Salen de las casas al publicar', state: 'retiring' },
  { key: 'drafts', title: 'Borradores que no están', sub: 'Se quedan en el pack', state: 'draft' },
]

/** BO · Actualizar desde archivo, then what the file changed (BO · Pack actualizado). */
function UpdateFromFile({ pack, file, onChange, onClose }: { pack: Pack; file: File; onChange: () => void; onClose: () => void }) {
  const update = useUpdateFromFile(pack.id)
  const { reset } = update
  // Another file chosen: start again.
  useEffect(() => reset(), [file, reset])
  const result = update.data

  if (result) {
    const kept = keptNote(result)
    return (
      <Dialog
        title={`${result.pack.title}, actualizado`}
        onClose={onClose}
        footer={
          <Button kind="primary" onClick={onClose}>
            {result.pack.changes > 0 ? 'Ver los cambios' : 'Hecho'}
          </Button>
        }
      >
        <p className="text-sm text-muted">
          {result.pack.changes > 0 ? 'Nada ha llegado a las casas todavía: publica para enviarlo, o descártalo.' : 'El archivo no cambia ninguna receta: el pack ya estaba así.'}
        </p>
        <Outcomes rows={updateOutcomes(result)} />
        {kept && <Note>{kept}</Note>}
        <OtherPacks result={result} />
        <Skipped result={result} />
      </Dialog>
    )
  }

  return (
    <Dialog
      title="Actualizar desde archivo"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          {update.isError ? (
            <Button icon={<Upload size={16} />} onClick={onChange}>
              Elegir otro archivo
            </Button>
          ) : (
            <Button kind="primary" icon={<Upload size={16} />} disabled={update.isPending} onClick={() => update.mutate(file)}>
              {update.isPending ? 'Actualizando…' : 'Actualizar'}
            </Button>
          )}
        </>
      }
    >
      <p className="text-sm text-muted">
        Las recetas se emparejan por su enlace. Lo que cambie espera a que publiques:{' '}
        {pack.status === 'published' && pack.households > 0 ? `${theHouseholds(pack.households)} siguen viendo el pack como está.` : 'hasta entonces, las casas no ven nada.'}
      </p>
      <FileBox file={file} error={update.isError} onChange={onChange} disabled={update.isPending} />
      {update.isError ? (
        <Alert title="No se ha cambiado nada">{update.error.message}</Alert>
      ) : (
        <>
          <Outcomes rows={RULES} />
          <Note>El título, la descripción, el idioma y la portada cambian ya, como al editarlos.</Note>
        </>
      )}
    </Dialog>
  )
}
