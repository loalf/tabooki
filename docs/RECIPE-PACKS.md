# Recipe packs

A recipe pack is a list of recipes chosen by hand and maintained by tabooki's admins, for example "Cenas rápidas" or "Batch cooking de domingo". Any household can add a pack to its library. The pack's recipes then show up in Recetas like the household's own, and the household can plan them, shop for them and rate them. When an admin adds, fixes or removes recipes in the pack, every household that added it sees the change.

Which packs to offer, what goes in each, and the steps for building one are in [PACK-CATALOG.md](PACK-CATALOG.md).

Packs matter most for **onboarding**: since open Google sign-up, every new account starts in an empty household, and an empty library gives the planner nothing to work with. With a pack, a new household can plan its first week within a minute of signing in.

Agreed 2026-12-04. Status: the backend is built, both the household side and the admin API (admin accounts with `app:admin:create`, `app:pack` for the console). Not built yet: the back office app (`backoffice/`) and its hosting on admin.tabooki.xyz, the origin filter, and the mobile screens.

## Decisions

| Topic | Decision |
|---|---|
| Who writes packs | Admins, in a separate **back-office** web app. Admins are **separate accounts**, not tabooki users with a role. |
| How a recipe gets in | The admin pastes a URL, the normal extraction pipeline runs, and the admin checks and fixes the recipe. Then they **publish**. Nothing reaches households before that. |
| What adding a pack does | Adds a **live link**. Pack recipes stay owned by the pack, and households read the same recipe rows. No copies are made. |
| Updates | **Always in sync.** Published additions, fixes and removals reach every household that added the pack. |
| What a household can change | Only its **personal layer**: favorite, rating, its own note, "plan next", and cooked (which already lives on the meal). Title, ingredients, steps and facts are read-only. |
| Removing | A household can hide **one recipe**, which stays hidden through later syncs, or **leave the whole pack**. |
| Admin deletes a recipe or retires a pack | It is **removed everywhere**: from libraries, suggestions, and today's and future plans (so from the lists built from them). **Past weeks are kept**, so the cooked history and ratings stay. |
| Same URL in a pack and in the household's own library | **The household's own recipe wins** and the pack's copy is hidden for that household. Sharing a link that is already in one of its packs says "ya está en tus recetas" and runs no extraction. |
| Which packs a household sees | Only **published** ones. Each pack has a **language** (es/en). A household sees every pack, those in the user's locale first. Recipes are already kept in both languages, so any pack reads fine either way. |
| How packs are shown | Cover, title, short description and recipe count, in an order the admin chooses. |
| AI features | Pack recipes are full members of the library: planner, search, similar recipes, swaps, taste conflicts, notes judgement and tag counts. |
| Mistakes in a pack recipe | Households can't edit, so a pack recipe gets an **"Avisar de un error"** action. The report goes to an inbox in the back office. |
| Where users meet packs | 1) A picker after the first sign-in. 2) The empty Recetas screen. 3) A "Packs" screen they can open at any time. |
| Scope | The back office and the household side ship **together**. |

## Words

- **Pack**: a list of recipes chosen by hand, with a title, description, cover, language, position and status (draft, published or retired).
- **Pack recipe**: a recipe owned by a pack.
- **Subscription**: a household has added a pack.
- **Library entry**: one recipe as one household sees it. It records where the recipe came from, whether it's hidden, and the household's personal layer.

## Data model

### Each pack is backed by its own household

A pack owns an internal `Household` row, marked `kind = pack`, that no user belongs to. The pack's sources, recipes, extraction runs, translations, annotations, embeddings and media all hang off that household. That way **the whole extraction pipeline runs unchanged**: `Source`, `ExtractionRun`, `ExtractSourceHandler`, translation, annotation and embedding all keep a non-null household, and the extraction costs of a pack land on the pack, which the back office can show.

Rules for the pack household:
- No user, invite or sign-up can ever point at it.
- The household-facing APIs never return it.
- The costs page for normal households never includes it.

```
Pack
  id, household (OneToOne, kind=pack), title, description, language (es|en),
  coverPath, position, status (draft|published|retired), publishedAt, createdAt, updatedAt

PackRecipe          — the pack's own record of each recipe, with its publishing state
  pack, recipe (owned by pack.household), status (draft|published|retired),
  position, publishedAt, retiredAt

PackSubscription
  household, pack, addedBy (User), createdAt      unique (household, pack)

LibraryEntry        — one row per recipe a household sees in its library
  household, recipe, origin (own|pack), subscription (nullable),
  state (visible|hidden|shadowed),
  favorite, rating, note, planNext, notesJudgement, createdAt
  unique (household, recipe)

PackReport
  pack, recipe, household, user, text, createdAt, resolvedAt, resolvedBy (Admin)

Admin
  id, email, passwordHash, name, createdAt, lastLoginAt
```

### `LibraryEntry`: one way to answer "what's in my library"

Today a household's library is `recipe.household = :household`, used in `HouseholdExtension`, `RecipeRepository::libraryOf()` and `tagCounts()`, the planner, search, similar recipes and swaps. That changes to **"recipes that have a `visible` library entry for this household"**.

- **Own recipes get an entry too.** Creating a recipe creates its `own` entry. One migration creates entries for every existing recipe and moves `favorite`, `rating`, `planNext` and `notesJudgement` off `Recipe` and onto them. Every recipe then has the same personal layer, and nothing has to ask "is this a pack recipe?" just to read a rating.
- `Recipe.notes` stays on the recipe. For own recipes it's the household's text, as today. For a pack recipe it's the curator's note (read-only), and the household's own note goes in `LibraryEntry.note`. The recipe page shows both.
- **Entries are written ahead of time, not worked out on each read.** Subscribing creates entries. Publishing pack changes adds and removes them. That keeps every library query a simple join, and at household scale (a few packs of 20 to 100 recipes) the row count is trivial.
- `hidden`: the household hid this pack recipe. Sync never shows it again. "Mostrar recetas ocultas" on the pack screen undoes it.
- `shadowed`: the household has its own recipe whose source has the same `normalizedUrl`. If the household deletes its own recipe, the entry goes back to `visible`. If it saves that URL later, the entry becomes `shadowed`.

### What households can read

- **Listing and search:** visible library entries only.
- **Reading one recipe** (`GET /recipes/{id}`): allowed when the household has an entry for it in any state, **or** one of its meal-plan entries points at it. Past weeks therefore still open a recipe from a pack the household has since left, or one that was retired. Only reading it (not a PATCH or any action): any published recipe of a published pack, so a pack's recipes open before the household adds it. Then `fromPack.added` is false.
- **Media:** `MediaController` serves pack-household media (thumbnails, covers) to every signed-in user, because covers are shown before anyone subscribes. Own-household media keep today's rule.

### What households can write

- `PATCH /recipes/{id}` keeps its shape. `favorite`, `rating`, `planNext` and `note` write to the library entry, for own and pack recipes alike, so the apps barely change.
- For a pack recipe, every other field, plus `DELETE` and `POST /recipes/{id}/extract`, answers **403**.
- `needsReview` is always false for pack recipes, because the admin reviewed them.

## Sync

Publishing a pack, or re-publishing its pending changes, applies them in one transaction. A Messenger message then fans them out to every subscriber:

| Pending change | What happens for each subscribed household |
|---|---|
| New recipe | Create a `visible` entry, or `shadowed` if the household owns the same URL. |
| Edited recipe | Nothing to fan out: households read the same row. Notes judgements go stale through `factsFingerprint()` and get queued again, as they do today. |
| Retired recipe | Delete the entry. Clear every meal-plan slot **from today on** that uses it, as the main dish or the side. Shopping lists are built from the plan, so they follow. Ticks already checked stay. Past weeks are untouched. |
| Retired pack | Same as retiring every recipe in it, and the subscriptions are removed. |

**Retired recipes are never deleted from the database.** Past meals and swap feedback keep pointing at them. `MealPlanEntry.recipe` is `ON DELETE SET NULL` today, and a hard delete would empty past weeks.

### Draft and live versions of a published recipe

Households read the live row, so fixes to a recipe that's already published wait as **corrections** on its `PackRecipe`: the fields exactly as a household's `PATCH /recipes/{id}` would send them. (Built this way instead of a second `Recipe` as a working copy: there is nothing to copy, and the fixes go through the same serializer and validation as any edit.) Each fix is checked against what the recipe would become when it is made. Publishing applies the corrections to the live row, keeping its id, so library entries, plans and ratings keep pointing at the same recipe. It then runs the usual side effects: translation, facts, weights, the catalog, and judging against each household's notes. The back office shows what's pending before publishing ("3 nuevas · 2 corregidas · 1 retirada"). Recipes nobody has yet (in review or ready) are edited directly.

## Household side (mobile/, which also serves the web)

Every screen is designed in `docs/design/kaku/tabooki.kaku` first (real 390×844 frames, Zen Maru), checked across all its states, and only then built.

### Screens and states

1. **Picker after sign-up.** It appears once, after the first sign-in, when the household has no recipes and no subscriptions. Headline: "¿Empezamos con algunas recetas?". It shows pack cards that can be ticked, packs in the user's locale first, and the main action "Añadir N packs". Skipping is always one tap ("Prefiero empezar de cero"). A member who joins an existing household never sees it.
2. **Empty Recetas.** Today it only invites you to share a first link. It gains a short row of pack cards and "Ver todos los packs". Once the library has recipes, this block is gone.
3. **Packs screen.** Opened from the Recetas header. It lists published packs as cards (cover, title, description, "24 recetas", and "Añadido" on packs the household has).
4. **Pack screen.** The cover and description, then the recipes as the usual list, then "Añadir a mis recetas" or "Quitar pack", and "Mostrar recetas ocultas (2)" when some are hidden. Before leaving, it says how many recipes go and how many of them are planned from today on ("3 están en tu menú de esta semana y se quitarán"). Before adding, a recipe opens to be read ("Receta de un pack · sin añadir"): no heart, "…", "Más como esta" or "Avisar de un error", and the bottom bar is "Añadir el pack · 28 recetas".
5. **Pack recipes inside Recetas.** A small "Cenas rápidas" label on the card and on the recipe page. On the recipe page, "Editar" is replaced by "Avisar de un error". The menu gains "Ocultar de mis recetas" (with the same "está en tu menú" warning when it applies). Favorite, rating and the household's own note work as on any recipe.
6. **Filtering.** The library's filter sheet gets an "Origen" group with "Mis recetas" and each subscribed pack.
7. **Sharing a link that's already in a pack.** The share flow says "Ya está en tus recetas (Cenas rápidas)" and opens that recipe.

Rework the surrounding screens too, not just the new ones. For example, the onboarding checklist idea (FEATURES §3.1, #24, "save 3 recipes") has to count pack recipes, or offer adding a pack as one of its steps.

### Endpoints

```
GET    /api/packs                       published packs: added, recipeCount, hiddenCount; reader's language first
GET    /api/packs/{id}                  one pack, with its recipes and which the household hid
POST   /api/packs/{id}/subscription     add pack            → creates entries
DELETE /api/packs/{id}/subscription     leave pack          → removes entries, clears meals from today on
POST   /api/recipes/{id}/library        { hidden: true|false }
POST   /api/recipes/{id}/report         { kind: amount|ingredient|step|photo|other, text }
```

- Recipes gain `fromPack` (`{ id, title }`, null for the household's own) and `householdNote` (the household's note on a pack recipe). `favorite`, `rating` and `planNext` are the reading household's.
- `/api/me` gains `offerPacks`: true once, for an empty household that has added no pack. PATCH it to false to skip the picker.
- Saving a link that one of the household's packs already has answers 422 with code `7c1d9e40-2b6a-4f3e-8d15-a9c4e2f0b7d3` and `payload: { recipe, pack: { id, title } }`, so the app opens that recipe.
- Still to do: an `origin` filter on `/api/recipes` for the filter sheet.

## Back office

### App and hosting

- **New `backoffice/`** at the repo root: a React + Vite + TypeScript SPA, web only. It's a desk tool, so there's no Expo. Its API types are generated from OpenAPI, like `frontend/`.
- Served on its own host, **admin.tabooki.xyz**, by the same FrankenPHP container. It calls **`/api/admin/*`** on the same Symfony app and database.
- **Admin accounts** are a separate `Admin` entity with its own provider and its own `admin` firewall on `^/api/admin`. They sign in with email and password and a session cookie scoped to the admin host. There's no Google sign-in. `app:admin:create` makes accounts, because there's no sign-up. A tabooki user session never grants admin access, and an admin session never grants user access.
- Admin actions run in the pack household's context, so the existing processors and the extraction pipeline need no admin special case beyond "which household am I acting as".

### Screens

1. **Sign in.**
2. **Packs.** Every pack with its status, recipe count, subscriber count and pending changes. They can be dragged to set the order.
3. **Pack editor.** Title, description, language and cover upload. Recipes are listed with their state (draft, published, has edits, retired) and can be reordered. "Añadir enlaces" pastes one or more URLs. The publish bar summarises pending changes, with **Publicar**.
4. **Recipe review.** The extracted recipe next to its source (thumbnail, caption, evidence), with the same fields the app's edit screen has, the facts and both languages. There's a button to run extraction again. Editing a published recipe works on its working copy.
5. **Reports inbox.** Open reports with links to the recipe, plus "Resuelto".
6. **Costs.** Extraction runs per pack (from `ExtractionRun` of each pack household).

### Endpoints (sketch)

```
POST   /api/admin/login · /logout · GET /me
GET    /api/admin/packs · POST /api/admin/packs · GET/PATCH /api/admin/packs/{id}
POST   /api/admin/packs/order           { ids[] }  the app's order
POST   /api/admin/packs/{id}/cover      multipart "file": JPEG, PNG or WebP up to 5 MB
POST   /api/admin/packs/{id}/links      { urls[] } → sources in the pack household, extraction queued
POST   /api/admin/packs/{id}/recipes/order · /publish · /discard · /retire
POST   /api/admin/packs/{id}/ready      { ids[] } those of them waiting for review are checked at once
POST   /api/admin/pack-recipes/{id}/ready · /retire { retire } · /extract   DELETE (never published only)
GET    /api/admin/recipes/{id}          the recipe, its source text, its pending corrections
PATCH  /api/admin/recipes/{id}          direct for drafts, corrections once published
DELETE /api/admin/recipes/{id}/corrections
GET    /api/admin/reports · POST /api/admin/reports/{id}/resolve
GET    /api/admin/costs?month=YYYY-MM
GET    /api/admin/packs/{id}/export     the pack as a bundle (see Pack bundles)
POST   /api/admin/packs/import          multipart "file": a bundle, as a new draft pack
POST   /api/admin/packs/{id}/import     multipart "file": the pack updated from a bundle
```

The pack detail carries each recipe's state (extracting, failed, review, ready, published, corrected, retiring) and `pending`: counts by kind and how many households the publish reaches. It also lists the recipes being retired that are on households' menus from today on, with how many households for each.

## Pack bundles

A pack fits in one zip file, `<slug>.tabooki-pack.zip`. It's used to write a pack locally and move it to prod without extracting or checking it again, and to keep copies of a pack. Back office: "Exportar" on a pack, "Importar pack" on the list, "Actualizar desde archivo" on a pack. Console: `app:pack export "<pack>" [file]` and `app:pack import <file> [--into="<pack>"]`. Code: `App\Library\Bundle`.

```
pack.json          {format: "tabooki-pack", version: 1, exportedAt, pack: {title, description, language, cover}, recipes: [files, in order]}
cover.webp         or .jpg/.png
recipes/01-….json  {state: ready|review|link, source: {url, title, author, thumbnailUrl, thumbnail},
                    recipe: (recipe:write fields), translation, factsEdited, factsVersion, extractedBy, confidence}
recipes/01-….jpg   the link's thumbnail
ingredients.json   {canonicalKey: {nameEs, nameEn, aisle, staple}}
```

- **What's in it**: the pack as the back office sees it. Published recipes include the fixes waiting for the next publish. Retired and retiring recipes are left out. Published and ready recipes export as `ready`, extracted ones as `review`, and failed or still extracting ones as `link`.
- **What's not**: ids, anything about households, costs, extraction runs, and the source's `evidence` (page text, transcripts). Extracting again fetches those anyway.
- **No AI calls again.** The translation comes along while it still fits the text. The facts come along with `factsVersion` (`Recipe::FACTS_VERSION`) when they were read from this text; with a different version they're read again. `ingredients.json` classifies the pack household's new ingredients, so `ClassifyIngredients` finds nothing left. Only `link` entries are extracted. Embedding still runs (it's cheap).
- **Import as a new pack**: a draft, at the end of the list, with the recipes `ready` or in review as the file says.
- **Update a pack**: recipes are matched by link (the stored normalized link, or the link normalized again). The title, description, language and cover are applied right away, like an edit. A new link is added. An unpublished recipe is replaced. A published recipe that differs gets the difference as **corrections**. A published recipe the file doesn't have gets **retire on publish**. An unpublished recipe the file doesn't have stays. Nothing reaches households before **Publicar**, and **Descartar cambios** undoes everything except the replaced drafts. A link retired from the pack is skipped.
- **Checks**: every recipe goes through `RecipeFields`, the PATCH validation, before anything is written. One invalid recipe rejects the file and names it. The zip is never unpacked to disk: only the files `pack.json` names are read, they must be `recipes/NAME.json` or images, and there are size and count limits. Images must be JPEG, PNG or WebP. They aren't re-encoded, because the image has no GD. Links that another pack also has are reported, because a household with both packs would see them twice.
- **Uploads** go through PHP's `upload_max_filesize` (200M) and `post_max_size` (210M), set in `backend/frankenphp/conf.d/10-app.ini` to match the 200 MB a bundle may unpack to.

## Pieces that change

- `Household` gets `kind` (`household` or `pack`). Sign-up, invites, costs and stats skip `pack`.
- `HouseholdExtension` changes for `Recipe` from `r.household = :h` to the library-entry join, with the read rule above for single recipes.
- `RecipeRepository::libraryOf()` and `tagCounts()`, `Planner`, `RecipeSearch`, `Library\Similarity`, `SimilarRecipeProvider`, `Taste\*` and `NotesQueue`/`JudgeNotesHandler` (which now stores its result per library entry) all move to the library entry.
- `RecipeProcessor` and `RecipeNormalizer` read and write the personal layer on the entry and add `origin`. They return 403 for edits to pack recipes.
- `LinkSaver` checks the household's pack recipes by `normalizedUrl` before saving a new source. Saving or deleting an own source flips matching pack entries between `shadowed` and `visible`.
- `MediaController` serves pack-household media to any signed-in user.
- Migration: create `own` entries for every recipe and move `favorite`, `rating`, `planNext` and `notesJudgement` onto them.

## Open for later

- How long a retired pack stays visible in the back office, and whether it can be brought back.
- Unlisted packs shared by link (left out on purpose for now).
- Two-factor sign-in for admins.
- Notifying households of pack updates ("Cenas rápidas tiene 4 recetas nuevas").
