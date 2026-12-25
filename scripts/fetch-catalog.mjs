// Fetch a real-world food catalog from the official TheMealDB API, then merge
// Foodienod's own seed dishes and ingredients.
//
// Run: npm run catalog:fetch
// Output: data/catalog/catalog.json
//
// This is a snapshot, not a claim of every food on Earth. TheMealDB's free
// developer key has no documented fixed list and newly added meals may not be
// returned by letter search. See doc/database-guide.md.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dishes as seedDishes } from '../src/dishes.js';
import { ingredientCatalog as seedIngredients } from '../src/ingredients.js';
import { cleanText, normalizeIngredient } from '../src/logic.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'data', 'catalog');
const OUT_FILE = path.join(OUT_DIR, 'catalog.json');
const API = 'https://www.themealdb.com/api/json/v1/1';
const SOURCE_URL = 'https://www.themealdb.com/';
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(url, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await sleep(400 * attempt);
    }
  }
  throw new Error(`Could not fetch ${url}: ${lastError?.message ?? 'unknown error'}`);
}

function splitTags(value) {
  if (!value) return [];
  return [...new Set(String(value).split(',').map((tag) => cleanText(tag, 24)).filter(Boolean))];
}

function splitSteps(instructions) {
  if (!instructions) return [];
  let lines = String(instructions)
    .split(/\r?\n+/)
    .map((line) => cleanText(line.replace(/^\s*(step\s*)?\d+[.):-]\s*/i, ''), 600))
    .filter((line) => line.length >= 3);
  if (lines.length < 2) {
    const sentences = cleanText(instructions, 3600)
      .split(/(?<=[.!?])\s+/)
      .map((line) => cleanText(line, 600))
      .filter((line) => line.length >= 10);
    if (sentences.length >= 2) lines = sentences;
  }
  return lines.slice(0, 30);
}

function mapMeal(meal) {
  const idMeal = cleanText(meal.idMeal, 20);
  const name = cleanText(meal.strMeal, 120);
  if (!idMeal || !name) return null;
  const area = cleanText(meal.strArea, 60);
  const countryField = cleanText(meal.strCountry, 60);
  const category = cleanText(meal.strCategory, 60) || 'Community';
  const country = area || countryField || 'Global';
  const tags = splitTags(meal.strTags);

  const ingredients = [];
  const seen = new Set();
  for (let i = 1; i <= 20; i += 1) {
    const label = cleanText(meal[`strIngredient${i}`], 80);
    const amount = cleanText(meal[`strMeasure${i}`], 60);
    if (!label) continue;
    const key = normalizeIngredient(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    ingredients.push({ name: key, label, amount });
  }
  if (ingredients.length === 0) return null;

  const steps = splitSteps(meal.strInstructions);
  const image = cleanText(meal.strMealThumb, 500);
  const sourceUrl = cleanText(meal.strSource, 500);
  const youtube = cleanText(meal.strYoutube, 200);

  return {
    id: `themealdb-${idMeal}`,
    slug: `themealdb-${idMeal}`,
    name,
    cuisine: area || 'Global',
    meal: category,
    category,
    emoji: '🍽️',
    country,
    origin: 'Not stated by source',
    description: `${category} dish${area ? ` from ${area} cuisine` : ''}. Imported recipe record.`,
    story: sourceUrl
      ? `Imported from TheMealDB. Source recipe: ${sourceUrl}`
      : 'Imported from TheMealDB. The source does not give a personal story.',
    ingredients,
    steps,
    tags,
    time: 'Not stated',
    difficulty: 'Not stated',
    servings: 0,
    imageUrl: image,
    source: 'themealdb',
    sourceId: idMeal,
    sourceUrl: sourceUrl || SOURCE_URL,
    license: 'TheMealDB developer API; attribution required; check TheMealDB terms for commercial release',
    metadata: {
      source: 'TheMealDB',
      sourceUrl: SOURCE_URL,
      apiRecordUrl: `${SOURCE_URL}meal/${idMeal}`,
      idMeal,
      area: area || null,
      countryField: countryField || null,
      category,
      tags,
      youtube: youtube || null,
      image,
      externalSource: sourceUrl || null,
      dateModified: cleanText(meal.dateModified, 40) || null,
      creativeCommonsConfirmed: meal.strCreativeCommonsConfirmed ?? null,
      imageSource: cleanText(meal.strImageSource, 500) || null,
      alternateName: cleanText(meal.strMealAlternate, 120) || null,
    },
  };
}

function ingredientImageUrl(name) {
  const fileName = String(name).trim().replace(/\s+/g, '_');
  if (!fileName) return '';
  return `${SOURCE_URL}images/ingredients/${encodeURIComponent(fileName)}.png`;
}

function mapWikidataDishes(bindings) {
  const byQid = new Map();
  for (const row of bindings) {
    const entity = row?.dish?.value;
    if (!entity) continue;
    const qid = entity.slice(entity.lastIndexOf('/') + 1);
    if (!/^Q\d+$/.test(qid)) continue;
    const current = byQid.get(qid) ?? { qid };
    current.name = current.name || cleanText(row.dishLabel?.value, 120);
    current.description = current.description || cleanText(row.desc?.value, 500);
    current.country = current.country || cleanText(row.countryLabel?.value, 80);
    if (!current.image && row.image?.value) {
      const secure = String(row.image.value).replace(/^http:\/\/commons\.wikimedia\.org/, 'https://commons.wikimedia.org');
      current.image = `${secure}${secure.includes('?') ? '&' : '?'}width=800`;
    }
    byQid.set(qid, current);
  }
  const dishes = [];
  for (const row of byQid.values()) {
    if (!row.name) continue;
    const wikidataUrl = `https://www.wikidata.org/wiki/${row.qid}`;
    dishes.push({
      id: `wikidata-${row.qid.toLowerCase()}`,
      slug: `wikidata-${row.qid.toLowerCase()}`,
      name: row.name,
      cuisine: row.country || 'Global',
      meal: 'Community',
      category: 'Dish',
      emoji: '🍽️',
      country: row.country || 'Global',
      origin: 'Not stated by source',
      description: row.description || `Dish record from Wikidata (${row.qid}).`,
      story: `Imported from Wikidata (${row.qid}). This source record has no recipe steps or ingredient list.`,
      ingredients: [],
      steps: [],
      tags: [],
      time: 'Not stated',
      difficulty: 'Not stated',
      servings: 0,
      imageUrl: row.image || '',
      source: 'wikidata',
      sourceId: row.qid,
      sourceUrl: wikidataUrl,
      license: 'Wikidata data is CC0; each Wikimedia Commons image keeps its own license. Check before redistribution.',
      metadata: {
        source: 'Wikidata',
        qid: row.qid,
        wikidataUrl,
        description: row.description || null,
        country: row.country || null,
        image: row.image || null,
        imageSource: row.image ? 'Wikimedia Commons' : null,
        note: 'Dish identity, country, description, and picture. No recipe text in this source.',
      },
    });
  }
  return dishes;
}

function mapSeedDish(dish) {
  return {
    id: dish.id,
    slug: dish.id,
    name: dish.name,
    cuisine: dish.cuisine,
    meal: dish.meal,
    category: dish.meal,
    emoji: dish.emoji,
    country: dish.country,
    origin: dish.origin,
    description: dish.description,
    story: dish.story,
    ingredients: dish.ingredients.map((item) => ({
      name: normalizeIngredient(item.name),
      label: item.label,
      amount: item.amount,
    })),
    steps: dish.steps,
    tags: dish.tags ?? [],
    time: dish.time,
    difficulty: dish.difficulty,
    servings: dish.servings,
    imageUrl: '',
    source: 'seed',
    sourceId: dish.id,
    sourceUrl: '',
    license: 'Foodienod demo content (fictional)',
    metadata: {
      tip: dish.tip ?? null,
      chef: dish.chef ?? null,
      theme: dish.theme ?? null,
      emoji: dish.emoji ?? null,
      fictionalDemo: true,
    },
  };
}

async function main() {
  console.log('Fetching TheMealDB ingredient list...');
  const ingredientResponse = await fetchJson(`${API}/list.php?i=list`);
  const rawIngredients = Array.isArray(ingredientResponse.meals) ? ingredientResponse.meals : [];

  console.log('Fetching meals by first letter (26 official API calls)...');
  const mealById = new Map();
  let failedLetters = 0;
  for (const letter of LETTERS) {
    try {
      const data = await fetchJson(`${API}/search.php?f=${letter}`);
      for (const meal of Array.isArray(data.meals) ? data.meals : []) {
        if (meal?.idMeal) mealById.set(String(meal.idMeal), meal);
      }
      process.stdout.write(`${letter}:${Array.isArray(data.meals) ? data.meals.length : 0} `);
    } catch (error) {
      failedLetters += 1;
      process.stderr.write(`\n[${letter}] ${error.message}\n`);
    }
    await sleep(120);
  }
  process.stdout.write('\n');

  const dishes = [];
  const skipped = [];
  for (const meal of mealById.values()) {
    const dish = mapMeal(meal);
    if (dish) dishes.push(dish);
    else skipped.push(meal.idMeal);
  }

  // Wikidata adds dish identity, country, description, and real Commons pictures.
  // These records have no ingredient list or steps in this source.
  let wikidataBindings = [];
  try {
    console.log('Fetching dish records from Wikidata SPARQL...');
    const wikidataUrl = `${WIKIDATA_SPARQL}?query=${encodeURIComponent(
      'SELECT ?dish ?dishLabel ?image ?countryLabel ?desc WHERE { ' +
        '?dish wdt:P31/wdt:P279* wd:Q746549 . ' +
        'OPTIONAL { ?dish wdt:P18 ?image . } ' +
        'OPTIONAL { ?dish wdt:P495 ?country . } ' +
        'OPTIONAL { ?dish schema:description ?desc . FILTER(LANG(?desc)="en") } ' +
        'SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }',
    )}`;
    const response = await fetch(wikidataUrl, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'FoodienodCatalog/0.1 (local development)' },
      signal: AbortSignal.timeout(150000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    wikidataBindings = Array.isArray(data?.results?.bindings) ? data.results.bindings : [];
  } catch (error) {
    console.error(`Wikidata fetch failed: ${error.message}`);
  }
  const wikidataDishes = mapWikidataDishes(wikidataBindings);
  dishes.push(...wikidataDishes);

  // Seed dishes are appended even if their name also appears in TheMealDB or Wikidata.
  for (const dish of seedDishes) dishes.push(mapSeedDish(dish));
  dishes.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  // Build a union ingredient catalog: TheMealDB list + every ingredient key used
  // by a dish + Foodienod seed catalog entries.
  const ingredientsByKey = new Map();
  const addIngredient = (rawName, fields = {}) => {
    const key = normalizeIngredient(rawName);
    const name = cleanText(fields.name ?? rawName, 80);
    if (!key || !name) return;
    const existing = ingredientsByKey.get(key);
    if (!existing) {
      ingredientsByKey.set(key, {
        key,
        name,
        description: cleanText(fields.description, 1200),
        type: cleanText(fields.type, 80),
        source: fields.source ?? 'themealdb',
        imageUrl: cleanText(fields.imageUrl, 500),
        aliases: [],
      });
      return;
    }
    if (existing.description.length < 40 && fields.description) existing.description = cleanText(fields.description, 1200);
    if (!existing.type && fields.type) existing.type = cleanText(fields.type, 80);
    if (!existing.imageUrl && fields.imageUrl) existing.imageUrl = cleanText(fields.imageUrl, 500);
    if (name && name !== existing.name && !existing.aliases.includes(name)) existing.aliases.push(name);
  };

  for (const item of rawIngredients) {
    addIngredient(item.strIngredient, {
      name: item.strIngredient,
      description: item.strDescription,
      type: item.strType,
      source: 'themealdb',
      imageUrl: ingredientImageUrl(item.strIngredient),
    });
  }
  for (const seed of seedIngredients) {
    addIngredient(seed.name, { name: seed.name, source: 'seed', emoji: seed.emoji });
  }
  for (const dish of dishes) {
    for (const line of dish.ingredients) {
      addIngredient(line.name, { name: line.label, source: dish.source === 'seed' ? 'seed' : 'themealdb' });
    }
  }
  const ingredients = [...ingredientsByKey.values()].sort((a, b) => a.key.localeCompare(b.key));

  const fetchedAt = new Date().toISOString();
  const catalog = {
    meta: {
      title: 'Foodienod open food catalog snapshot',
      fetchedAt,
      sources: [
        {
          name: 'TheMealDB',
          url: SOURCE_URL,
          apiBase: API,
          termsUrl: 'https://www.themealdb.com/terms_of_use.php',
          attribution: 'Recipe data and imagery: TheMealDB (https://themealdb.com/)',
          note: 'Fetched with the free developer key 1 through official API endpoints. Check TheMealDB terms before commercial release.',
        },
        {
          name: 'Wikidata',
          url: 'https://www.wikidata.org/',
          endpoint: WIKIDATA_SPARQL,
          termsUrl: 'https://www.wikidata.org/wiki/Wikidata:Licensing',
          note: 'Dish identity, country, description, and Wikimedia Commons pictures. Wikidata data is CC0; each Commons image keeps its own license.',
        },
        {
          name: 'Foodienod seed data',
          note: 'Fictional demo dishes and ingredient catalog from src/dishes.js and src/ingredients.js.',
        },
      ],
      counts: {
        themealdbMealsRequested: mealById.size,
        themealdbMealsMapped: dishes.filter((dish) => dish.source === 'themealdb').length,
        wikidataRows: wikidataBindings.length,
        wikidataDishes: wikidataDishes.length,
        seedDishes: dishes.filter((dish) => dish.source === 'seed').length,
        dishes: dishes.length,
        dishesWithImages: dishes.filter((dish) => dish.imageUrl).length,
        dishesWithIngredients: dishes.filter((dish) => dish.ingredients.length > 0).length,
        ingredients: ingredients.length,
        ingredientsWithImages: ingredients.filter((item) => item.imageUrl).length,
        themealdbIngredientRows: rawIngredients.length,
        skippedMeals: skipped.length,
        failedLetters,
      },
      limitations: [
        'This is a growing snapshot of public open data, not every ingredient, dish, or recipe on the web. No single complete list of every dish ever created exists.',
        'TheMealDB free data has uneven country, story, and origin fields; those fields are left as not stated rather than invented.',
        'Wikidata records give dish identity, country, description, and sometimes a picture, but no ingredient list or steps. They are searchable dish rows and do not join the ingredient graph until a recipe is added.',
        'Pictures are hotlinked source URLs (TheMealDB and Wikimedia Commons), not copied files. Check each source license before redistribution.',
        'More sources can be added with connectors and the same put_dishes operation; see doc/database-guide.md for the scale plan.',
      ],
      attribution: 'Recipe data and imagery: TheMealDB (https://themealdb.com/)',
    },
    ingredients,
    dishes,
  };

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(OUT_FILE, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');

  console.log(`Wrote ${path.relative(ROOT, OUT_FILE)}`);
  console.log(JSON.stringify(catalog.meta.counts, null, 2));
  if (failedLetters > 0) {
    console.error(`${failedLetters} letter request(s) failed. Re-run to refresh the snapshot.`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
