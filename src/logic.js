// Pure helpers used by the page, the tests, and the Lean proof model.
// Every function here returns new values and does not mutate its inputs.

const INGREDIENT_ALIASES = new Map([
  ['tomatoes', 'tomato'],
  ['potatoes', 'potato'],
  ['peaches', 'peach'],
  ['chillies', 'chilli'],
  ['chilies', 'chilli'],
  ['chili', 'chilli'],
  ['chillis', 'chilli'],
  ['ramen noodles', 'ramen'],
  ['noodles', 'ramen'],
  ['miso paste', 'miso'],
]);

export function cleanText(value, maxLength = 240) {
  const limit = Math.max(0, Number(maxLength) || 0);
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.slice(0, limit).trim();
}

export function titleCase(value) {
  return cleanText(value, 60).replace(/\b\p{L}/gu, (char) => char.toUpperCase());
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function toggleId(ids, id) {
  const list = Array.isArray(ids) ? ids : [];
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export function sanitizeIds(value, allowedIds) {
  if (!Array.isArray(value)) return [];
  const allowed = new Set(allowedIds);
  const result = [];
  for (const id of value) {
    if (typeof id === 'string' && allowed.has(id) && !result.includes(id)) {
      result.push(id);
    }
  }
  return result;
}

export function normalizeIngredient(value) {
  let text = cleanText(value, 60)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  if (INGREDIENT_ALIASES.has(text)) return INGREDIENT_ALIASES.get(text);
  if (text.endsWith('ies') && text.length > 4) {
    text = `${text.slice(0, -3)}y`;
  } else if (
    text.endsWith('s') &&
    !text.endsWith('ss') &&
    !text.endsWith('us') &&
    !text.endsWith('is') &&
    text.length > 3
  ) {
    text = text.slice(0, -1);
  }
  return INGREDIENT_ALIASES.get(text) ?? text;
}

// A dish matches only when every selected ingredient is used by that dish.
// The selection must have 2 or 3 ingredients. Results put simpler dishes first.
export function findDishMatches(dishes, selectedKeys) {
  if (!Array.isArray(dishes) || !Array.isArray(selectedKeys)) return [];
  const keys = [...new Set(selectedKeys.map(normalizeIngredient).filter(Boolean))];
  if (keys.length < 2 || keys.length > 3) return [];
  const matches = [];
  for (const dish of dishes) {
    const ingredients = Array.isArray(dish.ingredients) ? dish.ingredients : [];
    const dishKeys = [...new Set(ingredients.map((item) => normalizeIngredient(item.name)))];
    const matched = keys.filter((key) => dishKeys.includes(key));
    if (matched.length !== keys.length) continue;
    const missing = ingredients.filter((item) => !keys.includes(normalizeIngredient(item.name)));
    matches.push({ dish, matched, missing });
  }
  return matches.sort((a, b) => a.missing.length - b.missing.length || a.dish.name.localeCompare(b.dish.name));
}

export function searchDishes(dishes, query) {
  if (!Array.isArray(dishes)) return [];
  const text = cleanText(query, 80).toLowerCase();
  if (!text) return [];
  const tokens = text.split(' ').filter(Boolean);
  return dishes
    .map((dish) => {
      const name = String(dish.name ?? '').toLowerCase();
      const ingredients = Array.isArray(dish.ingredients) ? dish.ingredients : [];
      const haystack = [
        name,
        dish.cuisine,
        dish.country,
        dish.origin,
        dish.story,
        dish.description,
        ...(dish.tags ?? []),
        ...ingredients.map((item) => `${item.name} ${item.label}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!tokens.every((token) => haystack.includes(token))) return null;
      let score = 0;
      if (name === text) score += 100;
      else if (name.startsWith(text)) score += 70;
      else if (name.includes(text)) score += 50;
      for (const token of tokens) {
        if (name.includes(token)) score += 20;
        else if (haystack.includes(token)) score += 4;
      }
      return { dish, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.dish.name.localeCompare(b.dish.name))
    .map((item) => item.dish);
}

// Each non-empty line is "Ingredient | amount". The amount is optional.
export function parseIngredientLines(value) {
  if (typeof value !== 'string') return [];
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [labelPart, ...amountParts] = line.split('|');
      const label = cleanText(labelPart, 60);
      const amount = cleanText(amountParts.join('|'), 40);
      return { name: normalizeIngredient(label), label, amount };
    })
    .filter((item) => item.name && item.label);
}

export function parseStepLines(value) {
  if (typeof value !== 'string') return [];
  return value
    .split(/\r?\n/)
    .map((line) => cleanText(line, 400))
    .filter(Boolean);
}
