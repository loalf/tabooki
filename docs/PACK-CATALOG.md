# Pack catalog

The recipe packs tabooki offers, and how to build one. The feature itself (data model, sync, back
office) is in [RECIPE-PACKS.md](RECIPE-PACKS.md); this file is the editorial side: which packs,
what goes in them, and the steps that worked for the first one.

Audience: Spanish families. The planner fills **lunch and dinner** every day, so a pack should
help with a hearty *comida* and a lighter *cena*. Packs are written in Spanish (`language: es`);
titles fit 100 characters and descriptions 300.

## Status

| # | Pack | Status |
|---|------|--------|
| 1 | La semana resuelta | Live in prod, first in the picker, with its cover (2026-12-04). |
| 2 | Cuchara de toda la vida | Built in dev, 26 recipes reviewed and ready, published there with its cover (2026-12-04). Still to do: import into prod, check its foods there, publish, move to position 3. |
| 3 | Cenas en 20 minutos | Live in prod, second in the picker, 21 recipes with its cover (2026-12-04). |
| 4 | Batch cooking del domingo | To build |
| 5 | Que los peques coman de todo | To build |
| 6 | Pescado dos veces por semana | To build |
| 7 | Con Thermomix | To build |
| 8 | Comer bien gastando poco | To build |

**Picker order** (position in the back office's Packs list): 1, 3, 2, 5, 4, 6, 8, 7. The broad
packs go first and the device-specific one goes last.

## Rules for every pack

- **No link in two packs.** A pack recipe is hidden only when it matches one of the household's
  *own* recipes from the same link (`backend/src/Library/Packs.php`, "shadowed"). If two packs share
  a link, a household with both sees the recipe twice and the planner can pick it twice. Importing a
  bundle warns about shared links ("N enlaces están también en …"). Before building, check against
  every link already in a pack (query below) and against the lists in this file.
- **Dishes may repeat across packs, but keep it rare.** A household that adds three packs shouldn't
  get lentejas three ways. The "In it" lists below already avoid pack 1's dishes; keep doing that.
- **20–30 recipes.** Past about 40 a pack gets hard to check by hand.
- **Balance the slots.** Aim for about half lunch-type and half dinner-type recipes, unless the pack
  is about one of them (pack 3 is all dinners).
- **Mix sources.** No single site for more than about half the pack. Big Spanish blogs give the best
  extractions. Instagram and YouTube links extract too (from the video), but they can't be checked
  in advance the way blog pages can; add a few only if you have real ones.
- **Every link must be a real page you have fetched.** Never write a URL from memory.

## How to build a pack (what worked for pack 1)

All of this happens in **dev**. Prod only receives the finished pack, as a file.

### 1. Find candidate links from sitemaps

There's no web search here, but the big blogs publish sitemaps listing every post, so you can grep
real URLs by dish name. Send a normal browser User-Agent with `curl -sL -A "Mozilla/5.0 …"`.

| Site | Sitemaps | Notes |
|------|----------|-------|
| Recetas de Rechupete | `https://www.abc.es/recetasderechupete/post-sitemap.xml`, `post-sitemap2.xml` … `post-sitemap6.xml` (index: `https://www.recetasderechupete.com/sitemap_index.xml`) | Moved to abc.es. URLs end in `/<slug>/<id>/`. About 5,500 posts. JSON-LD on every recipe tried. |
| Cocina Casera | `https://cocina-casera.com/post-sitemap.xml`, `post-sitemap2.xml` … `post-sitemap4.xml` | About 3,300 posts. **Some older posts have no JSON-LD**: pollo-en-salsa, crema-de-calabaza and coliflor-gratinada were dropped for that. Check each one. |
| Directo al Paladar | `https://www.directoalpaladar.com/sitemap_index.xml` → one sitemap per category (`/categoria/recetas-…/sitemap.xml`) | About 4,600 recipe URLs. Many posts are round-ups ("17 recetas de …"); skip those. |
| Pequerecetas | `https://www.pequerecetas.com/sitemap_index.xml` → `recetas-sitemap1.xml` … `recetas-sitemap16.xml` | Children's recipes: a good source for pack 5. Not checked yet. |
| Hogarmania | 403 to curl | Skip, or try another way. |
| Bon Viveur | no `/sitemap.xml` | Not explored. |
| Recetas Gratis | `/sitemap.xml` is 404 | Not explored. |

Filter out articles that aren't recipes: slugs with `como-`, `trucos`, `errores`, `por-que`,
`que-es`, `mejores-recetas`, `ideas` or `N-recetas`.

### 2. Check every candidate page

Fetch each page and keep it only if it answers 200 **and** has JSON-LD with `"@type": "Recipe"`
and `"recipeIngredient"`. Extraction reads that first, and it's what makes results reliable. Also
look at the `<title>`, to be sure it's the dish you meant. The JSON-LD's `totalTime` (`PT15M`, or
`P0DT0H15M` on Directo al Paladar) is a quick first filter when a pack has a time limit, as pack 3
does. JSON-LD doesn't guarantee a good extraction: Directo al Paladar's quesadillas de mango has it
and still failed ("No hemos encontrado ninguna receta").

### 3. Check links already in packs

```sh
docker compose exec -T database sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "select p.title, s.url from pack_recipe pr join source s on s.id = pr.source_id join pack p on p.id = pr.pack_id"'
```

Run this in dev (and in prod if packs were created there directly), and compare with the lists in
this file.

### 4. Make a links-only bundle and import it

A pack bundle (RECIPE-PACKS.md, "Pack bundles") can hold bare links: `"state": "link"` recipes
are extracted when imported. Order the recipes the way the app should list them. For pack 1,
lunches and dinners alternate so the top of the list shows variety.

```
la-semana-resuelta.tabooki-pack.zip
  pack.json            {"format": "tabooki-pack", "version": 1,
                        "pack": {"title": "…", "language": "es", "description": "…", "cover": null},
                        "recipes": ["recipes/01-lentejas-estofadas.json", …]}
  ingredients.json     {}
  recipes/01-lentejas-estofadas.json   {"state": "link", "source": {"url": "https://…"}}
  …
```

File names must match `recipes/[A-Za-z0-9_-]{1,100}.json`. Then:

```sh
docker compose cp pack.tabooki-pack.zip php:/tmp/pack.tabooki-pack.zip
docker compose exec -T php php bin/console app:pack import /tmp/pack.tabooki-pack.zip
```

This creates a **draft** pack with every link "extracting". The `worker` container does the rest.
For pack 1's 28 links, extraction took about 3 minutes; the later jobs (annotation, nutrition,
translation, classification: about 150 messages) took another 10 or so. Wait until
`select count(*) from messenger_messages where delivered_at is null` reaches 0 before reviewing.

**Cost:** pack 1 came to about **$0.13** in AI for 28 recipes. See the "Costes de IA" screen, or
`extraction_run`.

### 5. Review in the back office

The back office runs in dev at http://localhost:5176 (`make backoffice`). Sign in with the dev admin
(`dev@tabooki.local`; ask the user for the password, or reset it with `app:admin:create
dev@tabooki.local --password=…`). For each recipe, open it, fix what's wrong, then mark it ready.
The checkboxes on recipes "Por revisar" let you mark many at once.

What needed a look in pack 1:
- **Quantities the source page leaves out.** The extractor says so in a note. Examples: oil, salt and
  tomato sauce in arroz a la cubana; peppers in ensalada de garbanzos; the dough in the pizza.
- **Stray characters at the end of titles**, taken from the page: `',` and `»,`. Pack 1's
  "Ensalada de pasta integral al estilo mediterráneo»," still has one.
- **Calorie counts that don't fit the dish**, such as 42 kcal for merluza en salsa verde.
- **Servings of 2** when the page says 4. Compare with the source.

What needed a look in pack 3, on top of those:
- **Minutes missing**: 10 of 23 had no prep or cook time, even where the page gives a total. The
  extractor puts the page's total in the notes ("Tiempo total indicado: 15 minutos"); split it into
  prep and cook.
- **Steps that break the promise**: a lettuce resting 30 minutes, prawns thawed "al día siguiente",
  rice boiled from raw in a fried-rice recipe. Reword them so they're optional or done ahead.
- **Ingredients the steps use but the list leaves out**, such as the tortillas in the wraps.
- **Cooked legumes classified as dry.** "Lentejas cocidas" got `lentils`, BEDCA's dry lentils at
  309 kcal/100 g, so a salad came out at 824 kcal a serving. Moving it to `lentils_cooked` brought it
  to 535. Check the canonical key of any cooked or canned legume (`chickpeas_cooked`,
  `pinto_beans_canned` and `lentils_cooked` exist).
- **Quantities per serving.** The extraction is faithful, so a page's odd portion comes through
  as it is. Read each recipe as a cook: is it enough, or far too much, for the servings it says?
- **A new canonical key's food.** The model describes a new food on its own, but may describe it
  cooked when the recipe weighs it raw (or the other way round). Check its kcal in `food`. Prod
  describes its own foods, so check them again there after the import.

What needed a look in pack 2, on top of those:
- **Dry legumes with cooked figures**: a dry legume should be 300–380 kcal/100 g. Run
  `select key, kcal from food where key in (…)` over the pack's legume keys.
- **Bones, shells and soaking water weighed as food.** Bones and soaking water (salt, baking soda)
  weigh 0 g; shellfish weigh what's eaten.
- **A stock the recipe makes and also lists as an ingredient** counts twice.
- **Big pots.** Stews feed more than the page says; compare meat and legume per serving.

**Fixing without the back office.** Without the admin password you can do the same fixes with
bundles: `app:pack export "<pack>" /tmp/x.zip`, edit `recipes/*.json` (and `ingredients.json` for a
new canonical key), zip it again and `app:pack import /tmp/x.zip --into="<pack>"`. Unpublished
recipes are replaced and go through the same validation. Only the changed text is translated and
annotated again. Set `"state": "ready"` in a recipe's file to mark it ready on import. A recipe
left out of the file (drop it from `pack.json` too) **stays in the pack**; delete it in the back
office.

Then add a **cover** ("Poner portada": JPEG, PNG or WebP up to 5 MB) and publish.

### 6. Take it to prod

1. Use "Exportar" on the dev pack page. Published and ready recipes go out as checked, with their
   translation, dish type, heaviness and nutrition, so prod runs no extraction or translation again
   (only a search embedding per recipe, about $0.00003 each). A 28-recipe pack with thumbnails is
   about 4 MB.
2. Prod must run commit `d6d5ce0` or later. See `docs/DEPLOY.md` and the `REVISION` file it
   describes.
3. Import it on admin.tabooki.xyz with "Importar pack". Uploads take up to 200 MB
   (`backend/frankenphp/conf.d/10-app.ini`). The console works too: `app:pack import <file>`
   inside the prod `php` container (DEPLOY.md shows the ssh and `docker compose` lines).
4. Publish it in prod and drag it to its place in the picker order.

**Gotcha:** after adding a backend route, dev answers "No route found" until you run
`docker compose exec php bin/console cache:clear`.

## 1. La semana resuelta (built)

> 28 recetas para planificar tu primera semana sin pensar: legumbres, pescado, carne, verdura y algún capricho, repartidos entre comidas y cenas.

The onboarding pack: the only one that can fill a balanced week on its own. It has 14 lunch-type
and 14 dinner-type recipes, alternating in the list. Sources: 13 Rechupete, 10 Cocina Casera,
5 Directo al Paladar. **Don't reuse these links:**

| # | Recipe | Link |
|---|--------|------|
| 1 | Lentejas estofadas | https://cocina-casera.com/lentejas-estofadas/ |
| 2 | Tortilla de patatas con cebolla | https://www.abc.es/recetasderechupete/tortilla-de-patatas-espanola-receta-paso-a-paso/5182/ |
| 3 | Garbanzos con espinacas | https://www.directoalpaladar.com/recetas-vegetarianas/garbanzos-con-espinacas-receta-tradicional |
| 4 | Crema de calabacín | https://www.abc.es/recetasderechupete/crema-de-calabacin/12152/ |
| 5 | Pollo asado al horno con patatas panaderas | https://www.abc.es/recetasderechupete/pollo-asado-facil-al-horno-con-patatas-panaderas/9535/ |
| 6 | Pisto murciano | https://www.abc.es/recetasderechupete/pisto-murciano-una-receta-tradicional-y-sencilla-llena-de-sabor/127653/ |
| 7 | Macarrones con chorizo | https://cocina-casera.com/macarrones-con-chorizo/ |
| 8 | Ensalada de pasta integral al estilo mediterráneo | https://www.abc.es/recetasderechupete/ensalada-de-pasta-integral-al-estilo-mediterraneo-receta-para-disfrutar-en-verano/73305/ |
| 9 | Arroz a la cubana | https://www.abc.es/recetasderechupete/arroz-a-la-cubana/14140/ |
| 10 | Lubina al horno con patatas, manzana y almejas | https://www.abc.es/recetasderechupete/lubina-al-horno-con-patatas/9196/ |
| 11 | Merluza en salsa verde | https://www.directoalpaladar.com/recetas-de-pescados-y-mariscos/como-hacer-merluza-en-salsa-verde-receta |
| 12 | Bonito encebollado | https://www.directoalpaladar.com/recetas-de-pescados-y-mariscos/receta-de-bonito-encebollado |
| 13 | Albóndigas de carne en salsa de almendras | https://cocina-casera.com/albondigas-en-salsa-de-almendras/ |
| 14 | Merluza a la plancha | https://www.abc.es/recetasderechupete/merluza-a-la-plancha-receta-sencilla-y-saludable-paso-a-paso/100759/ |
| 15 | Arroz con pollo | https://www.directoalpaladar.com/recetas-de-arroces/receta-de-arroz-con-pollo-un-plato-unico-insuperable |
| 16 | Crema de calabaza y zanahoria | https://cocina-casera.com/crema-de-calabaza-y-zanahoria/ |
| 17 | Guiso de judías blancas con verduras | https://cocina-casera.com/guiso-de-judias-blancas-con-verduras/ |
| 18 | Ensalada de garbanzos con atún | https://www.abc.es/recetasderechupete/ensalada-de-garbanzos/11459/ |
| 19 | Salmón al horno | https://cocina-casera.com/salmon-al-horno/ |
| 20 | Hamburguesas caseras | https://cocina-casera.com/como-hacer-hamburguesas-caseras/ |
| 21 | Estofado de ternera | https://cocina-casera.com/estofado-de-ternera/ |
| 22 | Pizza vegetal casera | https://www.abc.es/recetasderechupete/pizza-vegetal-como-preparar-pizza-casera-con-vegetales/9987/ |
| 23 | Espaguetis a la boloñesa | https://www.abc.es/recetasderechupete/espaguetis-bolonesa-spaguetti-alla-bolognesa/24331/ |
| 24 | Calabacines rellenos de carne picada | https://www.abc.es/recetasderechupete/calabacines-rellenos-de-carne-receta-paso-a-paso/4412/ |
| 25 | Pollo en salsa | https://cocina-casera.com/pollo-en-salsa-casero/ |
| 26 | Coliflor gratinada al horno con bechamel | https://www.abc.es/recetasderechupete/coliflor-gratinada-al-horno-con-bechamel/7220/ |
| 27 | Judías verdes con tomate | https://www.abc.es/recetasderechupete/judias-verdes-con-tomate-una-receta-casera-y-deliciosa/115147/ |
| 28 | Pollo al limón a la griega | https://www.directoalpaladar.com/recetas-de-carnes-y-aves/pollo-al-limon-a-griega-sencillo-jugoso-lleno-sabor |

## 2. Cuchara de toda la vida (built)

> Legumbres y guisos de los de siempre. Cocina una vez, come dos: casi todos aguantan bien en la nevera y se congelan.

- **Why:** the backbone of the Spanish *comida*, and of the "two or three legume meals a week" habit.
- **In it:** cocido madrileño, fabada asturiana, potaje de vigilia, patatas a la riojana, marmitako,
  alubias con almejas, lentejas con chorizo, caldo gallego, garbanzos con callos, judías pintas con
  arroz, sopa de cocido, porrusalda, olla podrida or puchero, guiso de patatas con costillas.
- **Slots:** mostly lunch. That's fine; the pack is for *comidas*.
- **Avoid:** pack 1's lentejas estofadas, garbanzos con espinacas, guiso de judías blancas and
  estofado de ternera. Use other legume dishes, or clearly different versions.
- **Note:** the dev database already has a test pack, "Cuchara de siempre" (3 recipes, Instagram
  links only). It was left alone: no link is shared.

Built in dev on 2026-12-04 from 26 links, all extracted, at about $0.13 in AI: 10 Rechupete,
9 Directo al Paladar, 7 Cocina Casera. All but the pochas, garbanzos con pulpo, porrusalda, sopa de
ajo and fogonero are lunch-only. Cover: "Portada · Cuchara de toda la vida" in
`docs/design/kaku/portadas.kaku`. Left out: olla gitana (no JSON-LD), Rechupete's "potaje con
bacalao" (it is garbanzos con bacalao y espinacas, too close to pack 1), and to keep the cocidos and
bean dishes few, olla podrida, berza malagueña, alubias rojas con verduras and verdinas con
langostinos.

The review changed:
- **Foods with cooked figures for dry legumes:** `chickpeas` (164 kcal/100 g), `tolosa_beans` (100)
  and `judiones_la_granja` (120) were described as cooked while every recipe weighs them dry.
  Corrected to USDA's dry figures (378, 341, 338) and re-weighed with `app:foods`. Pochas (fresh)
  had the dry `white_beans`; they're `fresh_white_beans` now. Canned alubias had dry `white_beans`
  too (392 kcal a serving from the beans alone); they're `white_beans_canned`.
- **What isn't eaten counted as food:** ham, knee and marrow bones, the puchero's salted bones
  (3 g of salt a serving), the baking soda of the soaking water (2.2 g of salt a serving in the
  cocido montañés), clams weighed in their shells. Bones and soaking water now weigh 0 g; the clams
  weigh what's eaten.
- **Counted twice:** the marmitako listed a homemade fumet and the 1.5 l of "fumet o agua" it makes,
  with 100 g of oil in the fumet (1060 kcal). The fumet is a tip in the notes now: 776 kcal.
- **Servings:** pots that feed more than the page says: the cocido (2.1 kg of meat, 6 → 8), the
  judiones (8), fabada, judías pintas con arroz, michirones and cocido montañés (4 → 6), and the
  guiso de costillas (2 → 3).
- **Text:** minutes on 13 recipes; the cocido's morcilla, which the steps cook but the list left
  out (the page's too); the ternera the puchero's steps never added; "cantidad no indicada" in the
  callos; 700 ml of water for 400 g of garbanzos; the oil for the tortillitas; a stray `»,`; wrong
  tags ("pescado" on the sopa de ajo, "rápida" on an 80-minute potaje).

Still heavy, and true to the dishes: sopa de ajo (868 kcal and 8 g of salt a serving: chorizo,
jamón ibérico, fried bread and broth), patatas a la riojana (6 g of salt), cocido (1023 kcal).

**Don't reuse these links:**

| # | Recipe | Link |
|---|--------|------|
| 1 | Cocido madrileño tradicional | https://www.abc.es/recetasderechupete/cocido-madrileno/6531/ |
| 2 | Marmitako de bonito | https://cocina-casera.com/marmitako-de-bonito/ |
| 3 | Lentejas con chorizo | https://cocina-casera.com/lentejas-con-chorizo/ |
| 4 | Sopa de ajo castellana | https://www.directoalpaladar.com/recetas-de-sopas-y-cremas/como-hacer-sopa-ajo-receta-sopa-castellana-tradicional |
| 5 | Fabada asturiana | https://cocina-casera.com/fabada-asturiana/ |
| 6 | Patatas a la riojana con chorizo | https://www.abc.es/recetasderechupete/patatas-a-la-riojana-o-guiso-de-patatas-con-chorizo/7094/ |
| 7 | Garbanzos guisados con pulpo | https://www.directoalpaladar.com/recetas-de-legumbres-y-verduras/garbanzos-guisados-pulpo-receta-facil-cuchareo-para-comer-bien-dar-bienvenida-al-frio |
| 8 | Caldo gallego | https://www.abc.es/recetasderechupete/caldo-gallego-receta-tradicional-gallega/4365/ |
| 9 | Pochas frescas a la navarra | https://www.directoalpaladar.com/recetas-de-legumbres-y-verduras/como-cocinar-pochas-frescas-a-la-navarra-receta |
| 10 | Guiso de pollo con garbanzos al pimentón | https://www.directoalpaladar.com/recetas-de-legumbres-y-verduras/guiso-de-pollo-con-garbanzos-al-pimenton-receta |
| 11 | Porrusalda de bacalao | https://www.abc.es/recetasderechupete/porrusalda-con-bacalao/12218/ |
| 12 | Judías pintas con arroz | https://www.abc.es/recetasderechupete/judias-pintas-con-arroz/112477/ |
| 13 | Callos a la madrileña | https://www.directoalpaladar.com/recetas-de-carnes-y-aves/callos-a-la-madrilena-receta-tradicional |
| 14 | Potaje de vigilia con tortillitas de San José | https://www.abc.es/recetasderechupete/potaje-de-vigilia-con-tortillitas-de-san-jose/56922/ |
| 15 | Guiso de patatas con costillas | https://cocina-casera.com/guiso-de-patatas-con-costillas/ |
| 16 | Alubias de Tolosa con sus sacramentos | https://www.directoalpaladar.com/recetas-de-legumbres-y-verduras/alubias-tolosa-clasico-plato-cuchara-gastronomia-vasca |
| 17 | Sopa de picadillo | https://www.abc.es/recetasderechupete/sopa-de-picadillo/18549/ |
| 18 | Fabes con almejas | https://www.abc.es/recetasderechupete/fabes-con-almejas-receta-asturiana-paso-a-paso/5456/ |
| 19 | Puchero andaluz | https://cocina-casera.com/puchero-andaluz/ |
| 20 | Garbanzos con chorizo a la sidra y calabaza | https://www.directoalpaladar.com/recetas-de-legumbres-y-verduras/garbanzos-con-chorizo-a-la-sidra-y-calabaza-receta-de-cuchara-para-llamar-al-frio |
| 21 | Patatas guisadas con fogonero | https://www.directoalpaladar.com/recetas-de-pescados-y-mariscos/patatas-guisadas-fogonero-sencillo-plato-casero-cuchara-lleno-sabor |
| 22 | Michirones murcianos | https://www.abc.es/recetasderechupete/michirones-murcianos-un-guiso-tradicional-de-habas-secas/131476/ |
| 23 | Potaje canario (potaje de berros) | https://cocina-casera.com/potaje-canario/ |
| 24 | Judiones de La Granja | https://www.abc.es/recetasderechupete/judiones-de-la-granja/23697/ |
| 25 | Alubias guisadas con calamar | https://www.directoalpaladar.com/recetas-de-legumbres-y-verduras/guisote-de-alubias-con-calamar-receta |
| 26 | Cocido montañés (potaje de berza) | https://cocina-casera.com/cocido-montanes/ |

## 3. Cenas en 20 minutos (built)

> Cenas ligeras para entre semana, listas en lo que se pone la mesa. Pocos ingredientes y casi nada que fregar.

Built in dev on 2026-12-04 from 24 links: 23 extracted, at about $0.11 in AI. Sources of the 21
kept: 8 Rechupete, 9 Cocina Casera, 4 Directo al Paladar. Every recipe takes 20 minutes or less,
going by the page's own times; the arroz frito needs rice cooked ahead, and says so. All 21 are
reviewed, fixed and marked ready. Quesadillas de mango (extraction failed) and gambas al ajillo
(920 kcal a serving from 20 tablespoons of oil) were deleted, and so was Rape a la plancha con tomillo y romero (Rechupete), whose potatoes take
15–20 minutes in the microwave and then rest 5. Published in dev with its cover ("Portada · Cenas
en 20 minutos" in `docs/design/kaku/portadas.kaku`).

**Don't reuse these links:**

| # | Recipe | Link |
|---|--------|------|
| 1 | Revuelto de setas y gambas | https://www.abc.es/recetasderechupete/revuelto-de-setas-gambas/89207/ |
| 2 | Ensalada César con pollo | https://www.abc.es/recetasderechupete/receta-de-ensalada-cesar/681/ |
| 3 | Noodles con tallo de brócoli, cúrcuma y cebolleta | https://www.directoalpaladar.com/recetas-vegetarianas/noodles-fideos-asiaticos-tallo-brocoli-curcuma-cebolleta-fresca-receta-lista-20-minutos-casi-cocinar |
| 4 | Salmón a la plancha con patatas al microondas | https://www.abc.es/recetasderechupete/salmon-a-la-plancha-con-patatas-al-microondas/141077/ |
| 5 | Wraps de pollo con salsa de yogur al curry | https://cocina-casera.com/wraps-pollo-la-plancha/ |
| 6 | Ensalada de lentejas | https://cocina-casera.com/ensalada-de-lentejas/ |
| 7 | Tortilla de champiñones al ajillo | https://www.abc.es/recetasderechupete/tortilla-de-champinones/82248/ |
| 10 | Pechugas de pollo en salsa de limón | https://cocina-casera.com/pechugas-de-pollo-en-salsa-de-limon/ |
| 11 | Espaguetis de calabacín con pesto genovés | https://www.abc.es/recetasderechupete/calabacines-con-pesto/24458/ |
| 12 | Ensalada griega | https://cocina-casera.com/ensalada-griega/ |
| 13 | Sepia a la plancha con ajo y perejil | https://www.abc.es/recetasderechupete/sepia-a-la-plancha-con-ajo-y-perejil-una-receta-lista-en-10-minutos/88579/ |
| 14 | Hamburguesa de pollo baja en calorías | https://cocina-casera.com/hamburguesa-de-pollo-baja-en-calorias/ |
| 15 | Revuelto de espinacas | https://www.directoalpaladar.com/recetas-vegetarianas/revuelto-espinaca-receta-que-te-puede-salvar-almuerzo-cena-10-minutos |
| 16 | Ñoquis con tomate cherry y albahaca | https://cocina-casera.com/noquis-con-tomate-cherry-y-albahaca/ |
| 17 | Sándwich club | https://www.abc.es/recetasderechupete/sandwich-club-receta-facil-paso-a-paso/9810/ |
| 18 | Ensalada de cuscús con tomates asados, feta y albahaca | https://www.directoalpaladar.com/recetas-vegetarianas/ensalada-cuscus-tomates-asados-queso-feta-albahaca-receta-complicaciones-deliciosa-que-se-hace-15-minutos |
| 20 | Solomillos de ternera a la plancha | https://cocina-casera.com/solomillos-de-ternera-plancha/ |
| 21 | Arroz frito con ajo | https://www.abc.es/recetasderechupete/arroz-frito-con-ajo/142867/ |
| 22 | Ensalada de judías pintas | https://www.directoalpaladar.com/recetas-vegetarianas/ensalada-judias-pintas-receta-facil-nutritiva-lista-15-minutos |
| 23 | Sándwich de aguacate y huevo escalfado | https://cocina-casera.com/sandwich-de-aguacate/ |
| 24 | Ensalada caprese | https://cocina-casera.com/ensalada-caprese/ |

Left out on purpose: crema de verduras (no cream checked came in under 20 minutes), huevos a la
flamenca (45), tortilla francesa rellena (38), quesadillas de pollo (45), and merluza en papillote
(none found).

The second review pass, done reading each recipe as a cook, changed:
- **Portions the page gets wrong:** César with 100 g of chicken for two (now 250 g, and half the
  sauce, which made far more than two salads need: 798 → 639 kcal); one courgette for four plates
  of courgette spaghetti (now four, with half the pesto: 580 → 358 kcal); 300 g of raw rice for two
  (arroz frito now serves 3); 4 wraps with 500 g of chicken for two (now serves 4, one wrap each).
- **Steps that still broke 20 minutes:** dry lentils cooked 40 minutes inside a step, cuscús left
  to cool fully, picatostes in the oven, sepia cleaned from whole. Now canned lentils, served
  warm, a pan, and "if it isn't cleaned".
- **Text the steps and list disagree on:** the sándwich club's "ajonesa de ajo negro", oil and
  "three slices" for four sandwiches; the cilantro the aguacate sandwich never used; the César's
  two garlic cloves and two yolks.
- **Wrong labels:** "pescado" on the lemon chicken, "pavo" on the sándwich club, and "baja en
  calorías" on a 617 kcal burger (now "Hamburguesa de pollo").
- **Grams:** 2 tbsp of chives weighed 30 g and 6 tbsp of basil 90 g.
- **Foods:** "fideos noodles" got `ramen_noodles`, instant fried ramen with 4.3 g of salt per
  100 g. Moved to a new `wheat_noodles`, which the model described as cooked (138 kcal) while the
  recipe weighs it dry; it was corrected to dry pasta's figures and re-weighed with `app:foods`.

The original plan for this pack:

- **Why:** dinner is the slot families struggle with most on weekdays. Second in the picker.
- **In it:** merluza en papillote, revuelto de setas y gambas, crema de verduras, tortilla francesa
  rellena, salteado de pollo y verduras, ensalada templada de lentejas, sándwich de pollo y aguacate,
  huevos a la flamenca, gambas al ajillo, wrap de pollo, quesadillas de verduras, tosta de revuelto
  de champiñones, sopa de fideos, pechuga de pavo a la plancha con verduras, berenjenas a la plancha
  con queso, ensalada César.
- **Slots:** all dinner. Keep every recipe at **20 minutes or less in total** (prep plus cooking).
  After extraction, check the minutes the back office shows and drop the ones that came out longer.
- **Avoid:** pack 1's merluza a la plancha, crema de calabacín and crema de calabaza. Rechupete has
  several revueltos (`revuelto-de-setas-gambas/89207/`, `tosta-de-revuelto-de-champinones…/51925/`).
- **Note:** dev also has a test pack, "Cenas rápidas", built from the user's own WhatsApp links. It
  isn't this pack.

## 4. Batch cooking del domingo

> Dos horas el domingo y la semana hecha. Recetas que mejoran de un día para otro, aguantan 4 días en nevera y se congelan.

- **Why:** batch cooking is huge in Spain right now, and these recipes cover several slots each.
- **In it:** albóndigas en salsa, salsa boloñesa, pollo en pepitoria, pisto, hummus, crema de
  puerros, croquetas para congelar, lentejas, carrillada al vino, ragú de ternera, caldo casero,
  canelones, empanada gallega, guiso de pollo con patatas, verduras asadas. Pack 2 has lentejas con
  chorizo and several caldos: pick lentejas another way (con verduras, con arroz).
- **Avoid:** pack 1 already has albóndigas en salsa de almendras, boloñesa, pisto murciano and
  lentejas estofadas. Pick other versions (albóndigas en salsa de tomate, pisto manchego…), or
  leave those dishes out.
- **Note:** say in the description, or check each recipe's steps, that it keeps 4 days in the fridge.

## 5. Que los peques coman de todo

> Platos que gustan a los niños y que llevan verdura y pescado sin que se note. Pensados para comer todos lo mismo.

- **Why:** families with young children are likely the biggest audience, and "one menu for
  everyone" is the promise that matters to them.
- **In it:** albóndigas de merluza, nuggets de pollo caseros, macarrones con salsa de verduras
  escondidas, hamburguesas de lentejas, croquetas de pescado, pizza casera de calabacín, crema de
  verduras con queso, tortitas de calabacín, palitos de merluza, arroz tres delicias casero, pasta
  con brócoli, lasaña de verduras.
- **Source:** Pequerecetas is built for exactly this (sitemaps above).
- **Avoid:** pack 1's hamburguesas caseras and pizza vegetal.

## 6. Pescado dos veces por semana

> El pescado sin complicaciones: al horno, en salsa o a la plancha, con fresco o congelado. Para comerlo más y sin espinas.

- **Why:** fish is what families most say they "should eat more" of, and it's the hardest to plan.
- **In it:** bacalao con tomate, dorada a la sal, merluza a la gallega, calamares encebollados,
  sardinas al horno, pescado en freidora de aire, salmón con verduras en papillote, rape en salsa,
  lenguado a la plancha, atún con tomate, mejillones a la marinera, pescadilla rebozada,
  bacalao al pil pil, caballa al horno.
- **Avoid:** pack 1 already has merluza en salsa verde, merluza a la plancha, lubina al horno,
  bonito encebollado and salmón al horno. Leave those dishes out. Pack 3 has salmón a la plancha,
  sepia a la plancha and a revuelto de setas y gambas, and pack 2 has marmitako, porrusalda de
  bacalao, patatas con fogonero, alubias con calamar, garbanzos con pulpo and fabes con almejas:
  pick other dishes, or clearly different versions.
- **Slots:** mix lunch and dinner. Favour boneless fish and frozen-friendly recipes, as the
  description promises.

## 7. Con Thermomix

> Recetas pensadas para Thermomix, de primeros a postres, con los pasos y velocidades de la máquina.

- **Why:** Thermomix ownership in Spain is unusually high, and the user's own WhatsApp links already
  include velocidadcuchara.com, vorwerk.com and thermomix-santander.es (`docs/recetas-links.txt`).
- **In it:** crema de calabaza, lentejas, risotto, salsa boloñesa, gazpacho, pan, natillas, hummus,
  crema de calabacín, arroz con leche, salmorejo.
- **Sources:** public blogs only. **Cookidoo recipes are behind a login**, and extraction can't read
  them. Directo al Paladar has a `recetas-con-thermomix` category. Velocidad Cuchara is a candidate,
  but hasn't been checked yet.
- **Note:** last in the picker. If you'd rather not tie a pack to a device, "Freidora de aire" is
  the alternative.

## 8. Comer bien gastando poco

> Menús sanos con ingredientes baratos y de temporada: legumbre, huevo, arroz, verdura y cortes económicos. Sin renunciar al sabor.

- **Why:** budget is a top worry, and the shopping list makes the saving visible.
- **In it:** arroz con verduras, huevos rotos con pimientos, garbanzos con bacalao desmigado,
  contramuslos al horno, sopa castellana, berenjenas rellenas, potaje de verduras, patatas
  a lo pobre, lentejas con arroz, tortilla de calabacín, pasta con atún y tomate, migas,
  arroz al horno.
- **Avoid:** pack 1's guiso de judías blancas, judías verdes con tomate and the tortilla de patatas
  link. Pack 2 has a sopa de ajo (sopa castellana: leave it out), lentejas con chorizo, judías
  pintas con arroz and potaje de vigilia. Pack 3 has an ensalada de lentejas and an ensalada de
  judías pintas.

## Later ideas

- **Fresquitos de verano**, a seasonal pack to publish in summer and retire after: gazpacho,
  salmorejo, ensaladas, pipirrana, ajoblanco.
- **Lunes sin carne**, for vegetarian weeks.
- **Freidora de aire**, if pack 7 stays tied to the Thermomix.
