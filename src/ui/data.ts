// Data types, seed content, and pure data helpers for the Effect UI app.
// The seed data and pure logic stay in src/data.js and src/logic.js.
import {
  chefHighlights,
  dishes,
  feedItems,
  ingredientCatalog,
  localOffers,
  starterPairings,
} from "../data.js";
import { cleanText, layoutFlavourGraph, normalizeIngredient, sanitizeIds, titleCase } from "../logic.js";

export const KEYS = {
  localRecipes: "foodienod:local-recipes:v1",
  localFeed: "foodienod:local-feed:v1",
  feedSupport: "foodienod:feed-support:v1",
  savedOffers: "foodienod:saved-offers:v1",
} as const;

export const LIMITS = {
  minIngredients: 2,
  name: 30,
  note: 240,
  localRecipes: 12,
  localFeed: 20,
} as const;

export const THEMES: ReadonlyArray<string> = ["saffron", "tomato", "olive", "plum", "ocean", "cocoa", "berry"];
export const GRAPH_DISH_LIMIT = 30;
export const NODE_PADDING = 5;
export const DB_FETCH_TIMEOUT_MS = 2500;

export type Theme = string;

export interface IngredientRow {
  name: string;
  label: string;
  amount: string;
}

export interface DishChef {
  name: string;
  kitchen: string;
  stage: string;
}

export interface Dish {
  id: string;
  name: string;
  cuisine: string;
  meal: string;
  emoji: string;
  theme: Theme;
  time: string;
  difficulty: string;
  servings: number;
  country: string;
  origin: string;
  description: string;
  story: string;
  ingredients: ReadonlyArray<IngredientRow>;
  steps: ReadonlyArray<string>;
  tip?: string;
  tags?: ReadonlyArray<string>;
  author?: string;
  chef?: DishChef | null;
}

export interface FeedItem {
  id: string;
  kind: string;
  author: string;
  role: string;
  avatar: string;
  theme: string;
  dishId: string;
  place?: string;
  stage?: string;
  note: string;
  tags?: ReadonlyArray<string>;
  likes?: number;
  backs?: number;
  time: string;
  isNew?: boolean;
  local?: boolean;
  recipePost?: boolean;
}

export interface Offer {
  id: string;
  restaurant: string;
  kind: string;
  area: string;
  title: string;
  description: string;
  code: string;
  terms: string;
  theme: string;
  emoji: string;
}

export interface Highlight {
  id: string;
  period: string;
  name: string;
  kitchen: string;
  dishId: string;
  quote: string;
  theme: string;
  emoji: string;
}

export interface Pairing {
  label: string;
  keys: ReadonlyArray<string>;
}

export interface CatalogItem {
  key: string;
  name: string;
  emoji: string;
  featured?: boolean;
}

export interface DbIngredient {
  key: string;
  name?: string;
  description?: string;
}

export interface Pick {
  key: string;
  name: string;
  emoji: string;
}

export interface GraphNode {
  id: string;
  type: string;
  dishId?: string;
  key?: string;
  label: string;
  emoji?: string;
  theme?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  dishId: string;
  ingredientKey: string;
}

export interface RawGraph {
  nodes: ReadonlyArray<GraphNode>;
  edges: ReadonlyArray<GraphEdge>;
}

export interface LayoutNode extends GraphNode {
  x: number;
  y: number;
  radius: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  dense: boolean;
  nodes: LayoutNode[];
  edges: GraphEdge[];
}

export interface Match {
  dish: Dish;
  matched: ReadonlyArray<string>;
  missing: ReadonlyArray<IngredientRow>;
}

export type DragState =
  | {
      mode: "node";
      pointerId: number;
      nodeId: string;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
      moved: boolean;
    }
  | {
      mode: "pan";
      pointerId: number;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
      moved: boolean;
    };

export interface PanelDrag {
  pointerId: number;
  startX: number;
  startY: number;
  left: number;
  top: number;
  hostW: number;
  hostH: number;
  panelW: number;
  panelH: number;
  moved: boolean;
}

export interface SourceMeta {
  totalDishes?: number;
  totalIngredients?: number;
  shownDishes?: number;
  shownIngredients?: number;
  shownLinks?: number;
  source?: string;
}

export const seedDishes = dishes as unknown as Dish[];
export const catalog = ingredientCatalog as unknown as CatalogItem[];
export const baseFeed = feedItems as unknown as FeedItem[];
export const offers = localOffers as unknown as Offer[];
export const highlights = chefHighlights as unknown as Highlight[];
export const pairings = starterPairings as unknown as Pairing[];

export const ariaBool = (value: boolean): "true" | "false" => (value ? "true" : "false");

export const AREAS: ReadonlyArray<string> = ["all", ...new Set(offers.map((offer) => offer.area))];

export function readStorage(key: string, fallback: unknown): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeStorage(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function newId(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}

export interface StoredState {
  localRecipes: Dish[];
  localFeed: FeedItem[];
  feedSupport: string[];
  savedOffers: string[];
}

export function normalizeLocalRecipe(raw: unknown): Dish | null {
  const item = raw as Record<string, unknown> | null;
  if (!item || typeof item !== "object" || typeof item.id !== "string") return null;
  const name = cleanText(item.name, 60) as string;
  const country = cleanText(item.country, 40) as string;
  const story = cleanText(item.story, 360) as string;
  if (!name || !country || !story) return null;
  const ingredients = Array.isArray(item.ingredients)
    ? (item.ingredients as Array<Record<string, unknown>>)
        .map((row) => ({
          name: (normalizeIngredient(row?.name ?? row?.label) as string) ?? "",
          label: cleanText(row?.label, 60) as string,
          amount: cleanText(row?.amount, 40) as string,
        }))
        .filter((row) => row.name && row.label)
    : [];
  const steps = Array.isArray(item.steps)
    ? (item.steps as unknown[]).map((step) => cleanText(step, 400) as string).filter(Boolean)
    : [];
  if (ingredients.length < 2 || steps.length < 3) return null;
  const theme = typeof item.theme === "string" && THEMES.includes(item.theme) ? item.theme : "saffron";
  return {
    id: item.id.slice(0, 80),
    name,
    cuisine: country,
    meal: "Community",
    emoji: "🍲",
    theme,
    time: (cleanText(item.time, 20) as string) || "25 min",
    difficulty: "Easy",
    servings: 2,
    country,
    origin: (cleanText(item.origin, 60) as string) || country,
    description: story,
    story,
    ingredients,
    steps,
    tip: "A community recipe. Taste as you cook and make it yours.",
    tags: ["Community recipe"],
    author: (cleanText(item.author, 30) as string) || "A Foodienod cook",
  };
}

export function normalizeLocalFeed(raw: unknown, allowedDishIds: ReadonlySet<string>): FeedItem[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Array<Record<string, unknown>>)
    .map((item): FeedItem | null => {
      if (!item || typeof item !== "object" || typeof item.id !== "string") return null;
      const dishId = typeof item.dishId === "string" ? item.dishId : "";
      const note = cleanText(item.note, LIMITS.note) as string;
      if (!allowedDishIds.has(dishId) || !note) return null;
      return {
        id: item.id.slice(0, 80),
        kind: "foodie",
        author: (cleanText(item.author, LIMITS.name) as string) || "Guest foodie",
        role: item.recipePost ? "Foodie · New recipe" : "Foodie",
        avatar: "🍴",
        theme: "berry",
        dishId,
        place: item.recipePost ? "Community recipe" : "",
        note,
        tags: item.recipePost ? ["New recipe"] : [],
        likes: 0,
        time: "Shared in this browser",
        isNew: true,
        local: true,
        recipePost: Boolean(item.recipePost),
      };
    })
    .filter((item): item is FeedItem => item !== null)
    .slice(0, LIMITS.localFeed);
}

export function loadStoredState(): StoredState {
  const rawRecipes = readStorage(KEYS.localRecipes, []);
  const localRecipes = (Array.isArray(rawRecipes) ? (rawRecipes as unknown[]) : [])
    .map(normalizeLocalRecipe)
    .filter((dish): dish is Dish => dish !== null)
    .slice(0, LIMITS.localRecipes);
  const allowedDishIds = new Set([...seedDishes.map((dish) => dish.id), ...localRecipes.map((dish) => dish.id)]);
  const localFeed = normalizeLocalFeed(readStorage(KEYS.localFeed, []), allowedDishIds);
  const allowedFeedIds = new Set([...baseFeed.map((item) => item.id), ...localFeed.map((item) => item.id)]);
  const feedSupport = sanitizeIds(readStorage(KEYS.feedSupport, []), [...allowedFeedIds]) as string[];
  const savedOffers = sanitizeIds(
    readStorage(KEYS.savedOffers, []),
    offers.map((offer) => offer.id),
  ) as string[];
  return { localRecipes, localFeed, feedSupport, savedOffers };
}

export interface DishWorld {
  localRecipes: ReadonlyArray<Dish>;
  dbDishes: ReadonlyArray<Dish>;
  extraDishes: ReadonlyArray<Dish>;
}

export function allDishes(world: DishWorld): Dish[] {
  return [...world.localRecipes, ...(world.dbDishes.length ? world.dbDishes : seedDishes), ...world.extraDishes];
}

export function findDish(world: DishWorld, searchDishes: ReadonlyArray<Dish>, id: string): Dish | null {
  return allDishes(world).find((dish) => dish.id === id) ?? searchDishes.find((dish) => dish.id === id) ?? null;
}

export function getCatalogItem(key: string, dbIngredients: ReadonlyArray<DbIngredient>) {
  const staticItem = catalog.find((item) => item.key === key) ?? null;
  const databaseItem = dbIngredients.find((item) => normalizeIngredient(item.key) === key) ?? null;
  if (!staticItem && !databaseItem) return null;
  return {
    key,
    name: staticItem?.name ?? databaseItem?.name ?? (titleCase(key) as string),
    emoji: staticItem?.emoji ?? "✦",
    description: databaseItem?.description ?? "",
  };
}

export function ingredientFromKey(key: string, dbIngredients: ReadonlyArray<DbIngredient>): Pick | null {
  const normalized = normalizeIngredient(key) as string;
  if (!normalized) return null;
  const item = getCatalogItem(normalized, dbIngredients);
  return item
    ? { key: item.key, name: item.name, emoji: item.emoji }
    : { key: normalized, name: titleCase(normalized) as string, emoji: "✦" };
}

// Merge a database dish row with the local seed metadata that the database
// does not store (theme, tip, chef note). Database fields win.
export function mergeDatabaseDish(raw: unknown, index: number): Dish | null {
  const row = raw as Record<string, unknown> | null;
  if (!row || typeof row.id !== "string" || !row.id) return null;
  const seed = seedDishes.find((item) => item.id === row.id) ?? null;
  const base = (seed ? { ...seed, ...row } : { ...row }) as Record<string, unknown>;
  const servings = Number(base.servings);
  const pick = <T,>(value: unknown, fallback: T): unknown => (value === undefined || value === null ? fallback : value);
  return {
    ...(base as unknown as Dish),
    theme: typeof base.theme === "string" && THEMES.includes(base.theme) ? base.theme : THEMES[index % THEMES.length],
    emoji: (cleanText(base.emoji, 8) as string) || seed?.emoji || "🍽️",
    meal: (cleanText(base.meal, 40) as string) || seed?.meal || "Dish",
    origin: (cleanText(base.origin, 80) as string) || seed?.origin || "",
    description: (cleanText(base.description, 400) as string) || seed?.description || "",
    story: (cleanText(base.story, 600) as string) || seed?.story || "",
    ingredients: Array.isArray(base.ingredients) ? (base.ingredients as IngredientRow[]) : (seed?.ingredients ?? []),
    steps: Array.isArray(base.steps) ? (base.steps as string[]) : (seed?.steps ?? []),
    tags: Array.isArray(base.tags) ? (base.tags as string[]) : (seed?.tags ?? []),
    time: (cleanText(base.time, 24) as string) || seed?.time || "Not stated",
    difficulty: (cleanText(base.difficulty, 24) as string) || seed?.difficulty || "Not stated",
    servings: Number.isFinite(servings) ? servings : (seed?.servings ?? 0),
    tip: pick(base.tip, seed?.tip ?? "") as string,
    chef: pick(base.chef, seed?.chef ?? null) as DishChef | null,
    author: pick(base.author, seed?.author ?? "") as string,
  };
}

export function recipeMetaText(dish: Dish): string {
  const parts: string[] = [];
  if (dish.time && dish.time !== "Not stated") parts.push(dish.time);
  if (dish.difficulty && dish.difficulty !== "Not stated") parts.push(dish.difficulty);
  if (Number(dish.servings) > 0) parts.push(`Serves ${dish.servings}`);
  return parts.join(" · ") || "Recipe details not stated by source";
}

export function dishSearchSubtitle(dish: Dish): string {
  return [dish.cuisine, dish.time, dish.country]
    .filter((value) => value && value !== "Not stated")
    .join(" · ");
}

export function truncateLabel(text: unknown, maxLength = 16): string {
  const value = String(text ?? "");
  return value.length > maxLength ? `${value.slice(0, maxLength - 1).trimEnd()}…` : value;
}

export function dishLabelLines(text: unknown): string[] {
  const words = String(text ?? "")
    .split(/\s+/)
    .filter(Boolean);
  let first = "";
  let rest = "";
  for (const word of words) {
    if (!first) first = word;
    else if (!rest && `${first} ${word}`.length <= 15) first += ` ${word}`;
    else rest = rest ? `${rest} ${word}` : word;
  }
  return [first, rest].filter(Boolean).map((line) => truncateLabel(line, 16));
}

export function edgeGeometry(a: LayoutNode, b: LayoutNode): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const x1 = a.x + ux * (a.radius + 2);
  const y1 = a.y + uy * (a.radius + 2);
  const x2 = b.x - ux * (b.radius + 2);
  const y2 = b.y - uy * (b.radius + 2);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export function loadLayout(graph: RawGraph | { nodes: ReadonlyArray<GraphNode>; edges: ReadonlyArray<GraphEdge> }, width: number, height: number): Layout {
  return layoutFlavourGraph(graph, width, height) as Layout;
}

