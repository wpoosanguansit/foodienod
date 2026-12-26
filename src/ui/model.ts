// Model and message schemas for the Foodienod web UI (Effect UI).
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { resolveSection, SECTION_IDS } from "../logic.js";
import { loadStoredState, type Dish, type FeedItem, type Layout, type Match, type Pairing } from "./data";

export const Msg = UiSchema.TaggedEnum({
  Noop: {},
  // Data loading
  StageResized: { width: Schema.Number, height: Schema.Number },
  GraphLoaded: { result: Schema.Any },
  // Sections and URL hash
  SectionShown: { section: Schema.String },
  HashChanged: { hash: Schema.String },
  SectionTabKey: { key: Schema.String, shift: Schema.Boolean },
  // Ingredient studio
  IngredientToggled: { key: Schema.String },
  PickerFilterChanged: { value: Schema.String },
  CustomIngredientChanged: { value: Schema.String },
  CustomIngredientSubmitted: {},
  PairingApplied: { keys: Schema.String },
  MatchesLoaded: { key: Schema.String, rows: Schema.Any },
  // Selected dishes and graph nodes
  DishClicked: { dishId: Schema.String },
  DishDetailsToggled: { dishId: Schema.String },
  ClearSelectedDishes: {},
  // Graph view and drag
  GraphPointerDown: {
    nodeId: Schema.NullOr(Schema.String),
    x: Schema.Number,
    y: Schema.Number,
    button: Schema.Number,
    pointerId: Schema.Number,
  },
  PointerMoved: { x: Schema.Number, y: Schema.Number, pointerId: Schema.Number },
  PointerUp: { pointerId: Schema.Number },
  GraphNodeKey: { kind: Schema.String, id: Schema.String, key: Schema.String, shift: Schema.Boolean },
  GraphNodeActivated: { kind: Schema.String, id: Schema.String },
  ZoomGraph: { direction: Schema.String },
  ResetGraphView: {},
  ClearClickSuppress: {},
  // Selected dishes window
  PanelPointerDown: { x: Schema.Number, y: Schema.Number, button: Schema.Number, pointerId: Schema.Number },
  PanelDragStarted: {
    pointerId: Schema.Number,
    startX: Schema.Number,
    startY: Schema.Number,
    left: Schema.Number,
    top: Schema.Number,
    hostW: Schema.Number,
    hostH: Schema.Number,
    panelW: Schema.Number,
    panelH: Schema.Number,
  },
  PanelKeyMove: { dx: Schema.Number, dy: Schema.Number },
  PanelKeyMoved: { left: Schema.Number, top: Schema.Number },
  // Dish search
  SearchChanged: { value: Schema.String },
  SearchLoaded: { query: Schema.String, results: Schema.Any },
  SearchSubmitted: {},
  SearchClosed: {},
  SearchFocused: {},
  SearchResultsKey: { key: Schema.String },
  SearchSuggestion: { value: Schema.String },
  SlashPressed: {},
  // Community feed
  FeedTabChanged: { tab: Schema.String },
  SupportToggled: { id: Schema.String },
  PostAuthorChanged: { value: Schema.String },
  PostDishChanged: { value: Schema.String },
  PostNoteChanged: { value: Schema.String },
  PostSubmitted: {},
  // Local offers
  AreaChanged: { area: Schema.String },
  OfferSaveToggled: { id: Schema.String },
  CopyCode: { code: Schema.String, offerId: Schema.String },
  CopyCompleted: { code: Schema.String, offerId: Schema.String, ok: Schema.Boolean },
  CopyReset: { code: Schema.String, offerId: Schema.String },
  // Submit recipe dialog
  SubmitDialogOpened: {},
  SubmitDialogClosed: {},
  SubmitFieldChanged: { field: Schema.String, value: Schema.String },
  RecipeSubmitted: {},
});

export type Msg = typeof Msg.Type;

const PanelPos = Schema.Struct({ left: Schema.Number, top: Schema.Number });

export const Model = Schema.Struct({
  section: Schema.Literals(["studio", "community", "local"]),
  // Browser-persisted state
  localRecipes: Schema.Array(Schema.Any),
  localFeed: Schema.Array(Schema.Any),
  feedSupport: Schema.Array(Schema.String),
  savedOffers: Schema.Array(Schema.String),
  // Ingredient studio
  picks: Schema.Array(Schema.Struct({ key: Schema.String, name: Schema.String, emoji: Schema.String })),
  pickFilter: Schema.String,
  ingredientError: Schema.String,
  customIngredient: Schema.String,
  selectedDishIds: Schema.Array(Schema.String),
  expandedDishIds: Schema.Array(Schema.String),
  // Graph source
  source: Schema.Literals(["loading", "database", "offline"]),
  sourceMeta: Schema.Any,
  dbDishes: Schema.Array(Schema.Any),
  dbIngredients: Schema.Array(Schema.Any),
  searchDishes: Schema.Array(Schema.Any),
  extraDishes: Schema.Array(Schema.Any),
  dbGraph: Schema.Any,
  // Graph view, layout, and drag
  layout: Schema.Any,
  layoutKey: Schema.String,
  stage: Schema.Struct({ width: Schema.Number, height: Schema.Number }),
  view: Schema.Struct({ scale: Schema.Number, tx: Schema.Number, ty: Schema.Number }),
  drag: Schema.Any,
  skipNextClick: Schema.Boolean,
  panelPos: Schema.NullOr(PanelPos),
  panelDrag: Schema.Any,
  // Dish search
  query: Schema.String,
  search: Schema.Struct({
    query: Schema.String,
    open: Schema.Boolean,
    results: Schema.Array(Schema.Any),
    selectFirst: Schema.Boolean,
  }),
  // Remote matches for the current picks
  matches: Schema.Any,
  // Community
  feedTab: Schema.Literals(["popular", "new"]),
  postAuthor: Schema.String,
  postDishId: Schema.String,
  postNote: Schema.String,
  postError: Schema.String,
  postErrorField: Schema.String,
  // Local offers
  activeArea: Schema.String,
  copy: Schema.NullOr(Schema.Struct({ code: Schema.String, status: Schema.Literals(["copied", "error"]) })),
  // Submit recipe dialog
  submit: Schema.Struct({
    open: Schema.Boolean,
    name: Schema.String,
    author: Schema.String,
    country: Schema.String,
    origin: Schema.String,
    story: Schema.String,
    ingredients: Schema.String,
    steps: Schema.String,
  }),
  submitError: Schema.String,
  submitErrorField: Schema.String,
  // Screen-reader announcement
  announcement: Schema.String,
});

export type Model = typeof Model.Type;

// The runtime model keeps richer data than the schema types show.
export interface AppModel extends Omit<Model, "layout" | "matches" | "dbGraph" | "sourceMeta" | "drag" | "panelDrag"> {
  layout: Layout | null;
  matches: { key: string; results: Match[] } | null;
  dbGraph: { nodes: ReadonlyArray<import("./data").GraphNode>; edges: ReadonlyArray<import("./data").GraphEdge> } | null;
  sourceMeta: import("./data").SourceMeta | null;
  drag: import("./data").DragState | null;
  panelDrag: import("./data").PanelDrag | null;
  localRecipes: Dish[];
  localFeed: FeedItem[];
}

export function initialModel(): AppModel {
  const stored = loadStoredState();
  return {
    section: resolveSection(window.location.hash, SECTION_IDS) as Model["section"],
    localRecipes: stored.localRecipes,
    localFeed: stored.localFeed,
    feedSupport: stored.feedSupport,
    savedOffers: stored.savedOffers,
    picks: [],
    pickFilter: "",
    ingredientError: "",
    customIngredient: "",
    selectedDishIds: [],
    expandedDishIds: [],
    source: "loading",
    sourceMeta: null,
    dbDishes: [],
    dbIngredients: [],
    searchDishes: [],
    extraDishes: [],
    dbGraph: null,
    layout: null,
    layoutKey: "",
    stage: { width: 1200, height: 720 },
    view: { scale: 1, tx: 0, ty: 0 },
    drag: null,
    skipNextClick: false,
    panelPos: null,
    panelDrag: null,
    query: "",
    search: { query: "", open: false, results: [], selectFirst: false },
    matches: null,
    feedTab: "popular",
    postAuthor: "",
    postDishId: "",
    postNote: "",
    postError: "",
    postErrorField: "",
    activeArea: "all",
    copy: null,
    submit: { open: false, name: "", author: "", country: "", origin: "", story: "", ingredients: "", steps: "" },
    submitError: "",
    submitErrorField: "",
    announcement: "",
  };
}

export type { Pairing };
