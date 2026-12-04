import { ArrowUpRight, ChevronRight, Flame, GripVertical, Languages, Minus, Pencil, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  type AdminRecipe,
  type Ingredient,
  type IngredientInput,
  type RecipeFields,
  useAdminRecipe,
  useDiscardCorrections,
  useExtractAgain,
  useMarkReady,
  usePack,
  useSaveRecipe,
} from '@/api/admin'
import { PageHeader } from '@/components/Layout'
import { Button, Card, Chip, ErrorNote, Eyebrow, inputClass, Label, PlatformIcon, Segmented, StatePill, Thumb } from '@/components/ui'
import { cn } from '@/lib/cn'
import { parseLine } from '@/lib/ingredientLine'

type Course = 'complete' | 'main' | 'side' | 'starter'
type Heaviness = 'light' | 'medium' | 'hearty'
type MealType = 'lunch' | 'dinner'

/** What the form edits: the recipe as it will be (with the fixes waiting, when there are). */
type Draft = {
  title: string
  servings: number
  prepMinutes: string
  cookMinutes: string
  mealTypes: MealType[]
  course: Course | null
  heaviness: Heaviness | null
  ingredients: IngredientInput[]
  steps: string[]
}

const WRITE_FIELDS = ['groupName', 'rawText', 'quantity', 'unit', 'name', 'prep', 'canonicalKey', 'optional', 'grams', 'gramsSource'] as const

/** An ingredient line as the API writes it (the read shape has more). */
function toInput(ingredient: Ingredient | IngredientInput): IngredientInput {
  const input: Record<string, unknown> = {}
  for (const field of WRITE_FIELDS) if (field in ingredient) input[field] = (ingredient as Record<string, unknown>)[field]
  return input as IngredientInput
}

function draftOf(data: AdminRecipe): Draft {
  const r = { ...data.recipe, ...(data.corrections ?? {}) } as AdminRecipe['recipe'] & RecipeFields
  return {
    title: r.title ?? '',
    servings: r.servings ?? 4,
    prepMinutes: r.prepMinutes?.toString() ?? '',
    cookMinutes: r.cookMinutes?.toString() ?? '',
    mealTypes: ((r.mealTypes as MealType[] | undefined) ?? ['lunch', 'dinner']).slice(),
    course: (r.course as Course | null | undefined) ?? null,
    heaviness: (r.heaviness as Heaviness | null | undefined) ?? null,
    ingredients: (r.ingredients ?? []).map(toInput),
    steps: (r.steps ?? []).slice(),
  }
}

const minutes = (value: string) => (value.trim() === '' ? null : Math.min(1440, Math.max(0, Math.round(Number(value)))))

/** Only what changed from what the form started with: a save that touches nothing changes nothing. */
function changes(start: Draft, now: Draft): RecipeFields {
  const fields: RecipeFields = {}
  if (now.title.trim() !== start.title) fields.title = now.title.trim()
  if (now.servings !== start.servings) fields.servings = now.servings
  if (minutes(now.prepMinutes) !== minutes(start.prepMinutes)) fields.prepMinutes = minutes(now.prepMinutes)
  if (minutes(now.cookMinutes) !== minutes(start.cookMinutes)) fields.cookMinutes = minutes(now.cookMinutes)
  if ([...now.mealTypes].sort().join() !== [...start.mealTypes].sort().join()) fields.mealTypes = now.mealTypes
  if (now.course !== start.course) fields.course = now.course
  if (now.heaviness !== start.heaviness) fields.heaviness = now.heaviness
  const steps = now.steps.map((s) => s.trim()).filter(Boolean)
  if (steps.join('\n') !== start.steps.join('\n')) fields.steps = steps
  const lines = now.ingredients.filter((i) => i.rawText.trim())
  if (JSON.stringify(lines) !== JSON.stringify(start.ingredients)) fields.ingredients = lines
  return fields
}

/** BO · Receta: check an extracted recipe against its source, or fix a published one. */
export function RecipePage() {
  const { id = '' } = useParams()
  const recipe = useAdminRecipe(id)
  if (recipe.isPending) return <p className="p-10 text-sm text-muted">Cargando…</p>
  if (recipe.isError) return <p className="p-10 text-sm text-muted">Esta receta no es de ningún pack.</p>
  return <Editor key={`${recipe.data.id}:${JSON.stringify(recipe.data.corrections)}:${recipe.data.recipe.updatedAt}`} data={recipe.data} />
}

function Editor({ data }: { data: AdminRecipe }) {
  const navigate = useNavigate()
  const packRecipe = data.packRecipe!
  const pack = usePack(data.pack.id)
  const save = useSaveRecipe(data.id, data.pack.id)
  const discard = useDiscardCorrections(data.id, data.pack.id)
  const ready = useMarkReady()
  const extract = useExtractAgain()
  const start = useMemo(() => draftOf(data), [data])
  const [draft, setDraft] = useState(start)
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const pending = changes(start, draft)
  const dirty = Object.keys(pending).length > 0
  const published = packRecipe.state === 'published' || packRecipe.state === 'corrected'
  const fixes = data.corrections ? Object.keys(data.corrections).length : 0

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const actions =
    packRecipe.state === 'review' || packRecipe.state === 'ready' ? (
      <>
        <Button icon={<RefreshCw size={16} />} disabled={extract.isPending} onClick={() => extract.mutate(packRecipe.id, { onSuccess: () => navigate(`/packs/${data.pack.id}`) })}>
          Extraer de nuevo
        </Button>
        {packRecipe.state === 'review' && (
          <Button kind="primary" disabled={dirty || ready.isPending} title={dirty ? 'Guarda antes los cambios' : undefined} onClick={() => ready.mutate(packRecipe.id, { onSuccess: () => navigate(`/packs/${data.pack.id}`) })}>
            ✓ Marcar como lista
          </Button>
        )}
      </>
    ) : (
      <>
        {data.corrections && (
          <Button kind="danger" disabled={discard.isPending} onClick={() => discard.mutate()}>
            Descartar cambios
          </Button>
        )}
        <Button kind="primary" onClick={() => navigate(`/packs/${data.pack.id}`)}>
          Volver al pack
        </Button>
      </>
    )

  return (
    <div className="flex flex-col gap-5 px-10 pt-7 pb-10">
      <PageHeader
        crumbs={
          <>
            <Link to="/">Packs</Link>
            <ChevronRight size={14} />
            <Link to={`/packs/${data.pack.id}`}>{data.pack.title}</Link>
          </>
        }
        title={draft.title || data.recipe.title || ''}
        state={<StatePill state={packRecipe.state} />}
        actions={actions}
      />
      {published && (
        <div className="flex items-center gap-2.5 rounded-[14px] bg-tint px-3.5 py-2.5">
          <Pencil size={15} className="shrink-0 text-action" />
          <p className="flex-1 text-sm font-bold">
            {fixes > 0 || dirty
              ? `Estás corrigiendo una copia. ${pack.data ? `${pack.data.households === 1 ? 'La casa que la tiene sigue' : `Las ${pack.data.households} casas siguen`}` : 'Las casas siguen'} viendo la versión publicada hasta que publiques el pack.`
              : 'Publicada: lo que cambies espera a la próxima publicación del pack.'}
          </p>
          {fixes > 0 && <span className="text-[13px] font-bold">{fixes === 1 ? '1 cambio' : `${fixes} cambios`}</span>}
        </div>
      )}
      <ErrorNote error={ready.error ?? extract.error ?? discard.error} />

      <div className="flex items-start gap-6">
        <Source data={data} />
        <Card className="flex min-w-0 flex-1 flex-col gap-4 p-[18px]">
          <div>
            <Label htmlFor="title">Título</Label>
            <input id="title" value={draft.title} maxLength={200} onChange={(e) => set('title', e.target.value)} className={`${inputClass} h-[42px]`} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Raciones</Label>
              <div className="flex h-[42px] items-center justify-between rounded-xl border-[1.5px] border-ink bg-bg px-3">
                <button type="button" aria-label="Menos" onClick={() => set('servings', Math.max(1, draft.servings - 1))}>
                  <Minus size={15} />
                </button>
                <span className="text-[15px] font-bold">{draft.servings}</span>
                <button type="button" aria-label="Más" onClick={() => set('servings', Math.min(50, draft.servings + 1))}>
                  <Plus size={15} />
                </button>
              </div>
            </div>
            <div>
              <Label htmlFor="prep">Prep (min)</Label>
              <input id="prep" inputMode="numeric" value={draft.prepMinutes} onChange={(e) => set('prepMinutes', e.target.value.replace(/\D/g, ''))} className={`${inputClass} h-[42px]`} />
            </div>
            <div>
              <Label htmlFor="cook">Fuego (min)</Label>
              <input id="cook" inputMode="numeric" value={draft.cookMinutes} onChange={(e) => set('cookMinutes', e.target.value.replace(/\D/g, ''))} className={`${inputClass} h-[42px]`} />
            </div>
          </div>
          <Ingredients
            lines={draft.ingredients}
            published={data.recipe.ingredients ?? []}
            showBefore={published}
            onChange={(lines) => set('ingredients', lines)}
          />
          <Steps steps={draft.steps} onChange={(steps) => set('steps', steps)} />
          <ErrorNote error={save.error} />
          {save.error && 'violations' in save.error && (save.error as { violations: { propertyPath: string; message: string }[] }).violations.length > 0 && (
            <ul className="text-[13px] text-action">
              {(save.error as { violations: { propertyPath: string; message: string }[] }).violations.map((v) => (
                <li key={v.propertyPath + v.message}>
                  {v.propertyPath}: {v.message}
                </li>
              ))}
            </ul>
          )}
          {dirty && (
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button kind="ghost" onClick={() => setDraft(start)}>
                Deshacer
              </Button>
              <Button kind="primary" disabled={save.isPending} onClick={() => save.mutate(pending)}>
                {published ? 'Guardar la corrección' : 'Guardar'}
              </Button>
            </div>
          )}
        </Card>
        <Facts data={data} draft={draft} set={set} />
      </div>
    </div>
  )
}

function Source({ data }: { data: AdminRecipe }) {
  const packRecipe = data.packRecipe!
  const thumbnail = data.recipe.source?.thumbnail ?? packRecipe.thumbnail
  const when = data.extractedAt ? new Date(data.extractedAt) : null
  return (
    <Card className="flex w-[320px] shrink-0 flex-col gap-2.5 p-4">
      <Eyebrow>Origen</Eyebrow>
      <Thumb src={thumbnail} className="h-[180px] w-full rounded-xl border-[1.5px] border-ink" iconSize={28} />
      <a href={packRecipe.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[13px] font-bold text-muted hover:text-ink">
        <PlatformIcon platform={packRecipe.platform} size={14} />
        <span className="truncate">{packRecipe.author ?? new URL(packRecipe.url).hostname}</span>
        <ArrowUpRight size={14} />
      </a>
      {data.caption && (
        <>
          <Eyebrow className="pt-1">Texto original</Eyebrow>
          <p className="max-h-72 overflow-auto text-[13px] leading-relaxed whitespace-pre-line">{data.caption}</p>
        </>
      )}
      {data.transcript && (
        <>
          <Eyebrow className="pt-1">Lo que dice el vídeo</Eyebrow>
          <p className="max-h-60 overflow-auto text-[13px] leading-relaxed text-muted whitespace-pre-line">«{data.transcript}»</p>
        </>
      )}
      <p className="flex items-center gap-1.5 pt-1 text-xs text-muted">
        <Sparkles size={14} />
        {[data.extractedBy, data.confidence != null ? `confianza ${data.confidence.toLocaleString('es-ES', { maximumFractionDigits: 2 })}` : null, when?.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })]
          .filter(Boolean)
          .join(' · ') || 'Escrita a mano'}
      </p>
    </Card>
  )
}

function Ingredients({ lines, published, showBefore, onChange }: { lines: IngredientInput[]; published: Ingredient[]; showBefore: boolean; onChange: (lines: IngredientInput[]) => void }) {
  const [dragged, setDragged] = useState<number | null>(null)
  const edit = (i: number, rawText: string) => {
    const next = lines.slice()
    const parts = parseLine(rawText)
    // A changed line loses what was read from the old text: the parts are read from the new one.
    next[i] = { rawText, groupName: lines[i].groupName ?? null, quantity: parts.quantity, unit: parts.unit, name: parts.name || null, prep: parts.prep, optional: parts.optional }
    onChange(next)
  }
  const move = (from: number, to: number) => {
    const next = lines.slice()
    const [line] = next.splice(from, 1)
    next.splice(to, 0, line)
    onChange(next)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold">Ingredientes · {lines.filter((l) => l.rawText.trim()).length}</span>
        <button type="button" className="flex items-center gap-1 text-[13px] font-bold" onClick={() => onChange([...lines, { rawText: '', groupName: lines.at(-1)?.groupName ?? null, optional: false }])}>
          <Plus size={14} /> Añadir
        </button>
      </div>
      <div className="flex flex-col rounded-[14px] border-[1.5px] border-line bg-bg px-3.5">
        {lines.length === 0 && <p className="py-3 text-sm text-muted">Sin ingredientes.</p>}
        {lines.map((line, i) => {
          const group = line.groupName ?? null
          const newGroup = group && group !== (lines[i - 1]?.groupName ?? null)
          const before = published[i]?.rawText
          const changed = showBefore && before !== undefined && before !== line.rawText
          return (
            <div key={i} draggable onDragStart={() => setDragged(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => dragged !== null && move(dragged, i)}>
              {newGroup && <p className="pt-3 pb-1 text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{group}</p>}
              <div className={cn('flex h-10 items-center gap-3', i < lines.length - 1 && 'border-b border-line', changed && '-mx-3.5 bg-tint px-3.5')}>
                <GripVertical size={16} className="shrink-0 cursor-grab text-line" />
                <input value={line.rawText} maxLength={255} onChange={(e) => edit(i, e.target.value)} placeholder="300 g de lentejas" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
                {changed && <span className="shrink-0 text-xs font-bold">antes: {before}</span>}
                <button type="button" aria-label="Quitar" className="shrink-0 text-muted hover:text-action" onClick={() => onChange(lines.filter((_, j) => j !== i))}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Steps({ steps, onChange }: { steps: string[]; onChange: (steps: string[]) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold">Pasos · {steps.filter((s) => s.trim()).length}</span>
        <button type="button" className="flex items-center gap-1 text-[13px] font-bold" onClick={() => onChange([...steps, ''])}>
          <Plus size={14} /> Añadir
        </button>
      </div>
      {steps.map((step, i) => (
        <div key={i} className="flex gap-2.5">
          <span className="mt-2 grid size-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-on-action">{i + 1}</span>
          <textarea
            value={step}
            rows={Math.max(2, Math.ceil(step.length / 70))}
            onChange={(e) => onChange(steps.map((s, j) => (j === i ? e.target.value : s)))}
            className="min-w-0 flex-1 resize-none rounded-xl border-[1.5px] border-line bg-bg px-3 py-2 text-sm leading-relaxed outline-none focus:border-ink"
          />
          <button type="button" aria-label="Quitar el paso" className="mt-2 shrink-0 self-start text-muted hover:text-action" onClick={() => onChange(steps.filter((_, j) => j !== i))}>
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </div>
  )
}

const ALLERGENS: Record<string, string> = {
  gluten: 'gluten', crustaceans: 'crustáceos', eggs: 'huevo', fish: 'pescado', peanuts: 'cacahuete', soy: 'soja', milk: 'leche',
  tree_nuts: 'frutos secos', celery: 'apio', mustard: 'mostaza', sesame: 'sésamo', sulphites: 'sulfitos', lupin: 'altramuz', molluscs: 'moluscos',
}

function Facts({ data, draft, set }: { data: AdminRecipe; draft: Draft; set: <K extends keyof Draft>(key: K, value: Draft[K]) => void }) {
  const recipe = data.recipe
  const allergens = (recipe.allergens ?? []) as string[]
  const kcal = (recipe.nutrition as { kcal?: number } | null | undefined)?.kcal
  const toggleMeal = (meal: MealType) =>
    set('mealTypes', draft.mealTypes.includes(meal) ? draft.mealTypes.filter((m) => m !== meal) : [...draft.mealTypes, meal])

  return (
    <div className="flex w-[300px] shrink-0 flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <Eyebrow>Datos</Eyebrow>
        <p className="text-[13px] font-bold">En una comida es</p>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['complete', 'Plato único'],
              ['main', 'Principal'],
              ['side', 'Acompañamiento'],
              ['starter', 'Entrante'],
            ] as const
          ).map(([value, label]) => (
            <Chip key={value} on={draft.course === value} onClick={() => set('course', value)}>
              {label}
            </Chip>
          ))}
        </div>
        <p className="text-[13px] font-bold">Bueno para</p>
        <div className="flex gap-1.5">
          <Chip on={draft.mealTypes.includes('lunch')} onClick={() => toggleMeal('lunch')}>
            Comida
          </Chip>
          <Chip on={draft.mealTypes.includes('dinner')} onClick={() => toggleMeal('dinner')}>
            Cena
          </Chip>
        </div>
        <p className="text-[13px] font-bold">Cuánto llena</p>
        <Segmented
          options={[
            { value: 'light', label: 'Ligera' },
            { value: 'medium', label: 'Normal' },
            { value: 'hearty', label: 'Mucho' },
          ]}
          value={draft.heaviness}
          onChange={(v) => set('heaviness', v)}
        />
        <p className="text-[13px] font-bold">Alérgenos</p>
        {allergens.length === 0 ? (
          <p className="text-[13px] text-muted">{recipe.allergensComplete ? 'Ninguno de los 14' : 'Aún sin saber'}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {allergens.map((a) => (
              <span key={a} className="rounded-lg border-[1.5px] border-action px-2 py-0.5 text-xs font-bold text-action">
                {ALLERGENS[a] ?? a}
              </span>
            ))}
          </div>
        )}
        {kcal != null && (
          <p className="flex items-center gap-1.5 pt-0.5 text-[13px] font-bold">
            <Flame size={15} className="text-paprika" /> {kcal} kcal por ración · estimado
          </p>
        )}
      </Card>
      <Card className="flex flex-col gap-2.5 p-4">
        <Eyebrow>Idiomas</Eyebrow>
        <p className="text-sm font-bold">{recipe.language === 'en' ? 'Escrita en inglés' : 'Escrita en español'}</p>
        <p className="flex gap-1.5 text-xs text-muted">
          <Languages size={14} className="shrink-0" />
          {recipe.language === 'en' ? 'Al guardar se rehace el español.' : 'Al guardar se rehace el inglés.'} Cada casa la lee en el suyo.
        </p>
      </Card>
    </div>
  )
}
