/**
 * An ingredient line typed in the editor ("2 dientes de ajo picado") read into its parts: how
 * much, in what unit, of what, and how it's prepared. Simple rules, no model: the line as typed
 * stays the source of truth (it's what the recipe shows), the parts only help the shopping list,
 * the scaling and finding its food.
 */
export type LineParts = { quantity: number | null; unit: string | null; name: string; prep: string | null; optional: boolean };

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const WORD_AMOUNTS: Record<string, number> = { un: 1, una: 1, uno: 1, medio: 0.5, media: 0.5, a: 1, an: 1, one: 1, half: 0.5 };

const UNITS = new Set(
  [
    'g', 'gr', 'grs', 'gramo', 'gramos', 'kg', 'kilo', 'kilos', 'mg', 'ml', 'cl', 'dl', 'l', 'litro', 'litros',
    'cda', 'cdas', 'cucharada', 'cucharadas', 'cdta', 'cdtas', 'cucharadita', 'cucharaditas', 'cs', 'cc',
    'taza', 'tazas', 'vaso', 'vasos', 'vasito', 'vasitos', 'diente', 'dientes', 'pizca', 'pizcas', 'puñado', 'puñados',
    'chorro', 'chorros', 'chorrito', 'chorritos', 'lata', 'latas', 'bote', 'botes', 'sobre', 'sobres', 'loncha', 'lonchas',
    'rebanada', 'rebanadas', 'rodaja', 'rodajas', 'ramita', 'ramitas', 'rama', 'ramas', 'manojo', 'manojos', 'paquete', 'paquetes',
    'pastilla', 'pastillas', 'filete', 'filetes', 'trozo', 'trozos', 'copa', 'copas', 'hebra', 'hebras',
    'oz', 'lb', 'lbs', 'pound', 'pounds', 'cup', 'cups', 'tbsp', 'tbs', 'tablespoon', 'tablespoons', 'tsp', 'teaspoon', 'teaspoons',
    'clove', 'cloves', 'pinch', 'pinches', 'can', 'cans', 'handful', 'handfuls', 'slice', 'slices', 'sprig', 'sprigs', 'bunch',
    'bunches', 'stick', 'sticks', 'piece', 'pieces', 'liter', 'liters', 'litre', 'litres',
  ],
);

/** How a food is cut or handled, at the end of the line ("ajo picado", "chorizo en rodajas"). */
const PREP = new RegExp(
  String.raw`\s+((?:(?:muy|finamente|finely|roughly)\s+)?(?:` +
    [
      'picad[oa]s?', 'troceado?s?', 'trocead[oa]s?', 'cortad[oa]s?', 'pelad[oa]s?', 'laminad[oa]s?', 'filetead[oa]s?', 'triturad[oa]s?',
      'machacad[oa]s?', 'batid[oa]s?', 'cocid[oa]s?', 'escurrid[oa]s?', 'lavad[oa]s?', 'deshuesad[oa]s?', 'desmenuzad[oa]s?',
      'derretid[oa]s?', 'tamizad[oa]s?', 'en (?:rodajas|dados|daditos|tiras|juliana|láminas|trozos|cuartos|brunoise|aros)',
      'a (?:dados|daditos|trozos|temperatura ambiente)', 'chopped', 'minced', 'diced', 'sliced', 'peeled', 'crushed', 'beaten',
      'drained', 'melted', 'halved', 'quartered',
    ].join('|') +
    String.raw`)(?:\s+(?:fin[oa]s?|grues[oa]s?|pequeñ[oa]s?))?)$`,
  'i',
);

const OPTIONAL = /\s*(?:\(\s*(?:opcional|optional)\s*\)|,?\s*\b(?:opcional|optional)\b)\s*/i;

/** A number at the start: "2", "1,5", "1/2", "1 1/2", "1½", "½", "2-3" (its lower end), "un", "medio". */
function readQuantity(text: string): { quantity: number; rest: string } | null {
  const number = /^(\d+)\s+(\d+)\/(\d+)|^(\d+)\/(\d+)|^(\d+(?:[.,]\d+)?)\s*([½¼¾⅓⅔])?|^([½¼¾⅓⅔])/.exec(text);
  if (number) {
    const [whole, a, b, c, d, e, decimal, vulgar, alone] = number;
    const quantity = a
      ? Number(a) + Number(b) / Number(c)
      : d
        ? Number(d) / Number(e)
        : decimal
          ? Number(decimal.replace(',', '.')) + (vulgar ? FRACTIONS[vulgar] : 0)
          : FRACTIONS[alone];
    // "2-3 dientes": the lower end, as for timers.
    const rest = text.slice(whole.length).replace(/^\s*(?:-|–|a|to)\s*\d+(?:[.,]\d+)?/, '');
    return Number.isFinite(quantity) && quantity > 0 ? { quantity, rest } : null;
  }
  const word = /^(\p{L}+)\s+/u.exec(text);
  if (word && WORD_AMOUNTS[word[1].toLowerCase()] !== undefined) {
    return { quantity: WORD_AMOUNTS[word[1].toLowerCase()], rest: text.slice(word[0].length) };
  }
  return null;
}

export function parseLine(line: string): LineParts {
  let text = line.replace(/^\s*(?:[-*•·])\s+/, '').trim();
  const optional = OPTIONAL.test(text);
  if (optional) text = text.replace(OPTIONAL, ' ').trim().replace(/,$/, '');

  let quantity: number | null = null;
  let unit: string | null = null;
  const amount = readQuantity(text);
  if (amount) {
    quantity = amount.quantity;
    text = amount.rest.trim();
    // "300g", "300 g", "2 dientes": a unit right after the number.
    const word = /^(\p{L}+\.?)(?=\s|$)/u.exec(text);
    if (word && UNITS.has(word[1].replace(/\.$/, '').toLowerCase())) {
      unit = word[1].replace(/\.$/, '');
      text = text.slice(word[0].length).trim();
    }
    text = text.replace(/^(?:de|del|of)\s+/i, '');
  }

  let name = text;
  let prep: string | null = null;
  const comma = text.indexOf(',');
  if (comma > 0) {
    name = text.slice(0, comma).trim();
    prep = text.slice(comma + 1).trim() || null;
  } else {
    const match = PREP.exec(text);
    // "carne picada" is the food, not minced meat.
    if (match && match.index > 0 && !/^carne$/i.test(text.slice(0, match.index))) {
      name = text.slice(0, match.index).trim();
      prep = match[1];
    }
  }
  return { quantity, unit, name: name.trim(), prep, optional };
}

/** "300 g", "1 ½", "2 dientes"; null when the line gives no amount ("sal"). */
export function formatAmount(quantity: number | null | undefined, unit: string | null | undefined, locale: string): string | null {
  if (quantity == null) return unit ?? null;
  const whole = Math.floor(quantity);
  const rest = Math.round((quantity - whole) * 100) / 100;
  const vulgar = Object.entries(FRACTIONS).find(([, v]) => Math.abs(v - rest) < 0.01)?.[0];
  const number =
    vulgar && quantity < 10
      ? `${whole > 0 ? `${whole} ` : ''}${vulgar}`
      : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(quantity);
  return unit ? `${number} ${unit}` : number;
}

const SHORT: Record<string, string> = {
  cucharada: 'cda', cucharadas: 'cdas', cucharadita: 'cdta', cucharaditas: 'cdtas', gramo: 'g', gramos: 'g', kilo: 'kg', kilos: 'kg',
  litro: 'l', litros: 'l', tablespoon: 'tbsp', tablespoons: 'tbsp', teaspoon: 'tsp', teaspoons: 'tsp', pound: 'lb', pounds: 'lb',
};

/** A unit as short as the editor's amount column needs ("cucharada" → "cda"); the line keeps it whole. */
export function shortUnit(unit: string | null | undefined): string | null {
  return unit ? (SHORT[unit.toLowerCase()] ?? unit) : null;
}
