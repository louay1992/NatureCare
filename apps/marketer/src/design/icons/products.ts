// What the products, tab bar and preview-tool icons of «متحرّك وتفاعلي» show (owner's brief §9, §10), decided from real
// events only: the favourites list and its save, the cart, the chosen view and filters, the tab she chose, the preview
// fetch. Nothing here changes data, saves or navigates; the icons only draw what these say. Pure (no React Native), so
// rapid sequences are tested with node (tests/icons-products.test.ts).
//
// Timing of this part of the family. It follows tokens.ts and the lead's phase-1 review: an entrance totals ≤ 600 ms, a
// change of state ≤ 450 ms (chained steps added up, a spring counted at its perceived duration), the finger lifting is
// a timed 170 ms strong ease-out, the only spring is the short swing below, and a tab chosen (hundreds of times a day)
// moves parts only, in ≤ 320 ms.
import { iconTiming } from "./tokens.ts";

export const productTiming = {
  press: 110,
  release: 170,
  /** A tab chosen: one short part motion, the bar never replays. */
  select: 300,
  /** It starts once the bar's marker has mostly reached the tab (the marker glides 330 ms, ease-out): before that
   *  the tab's ink sits on the dark bar and the motion would not be seen. */
  selectDelay: 90,
  /** The active tab's gold detail and deeper tint arrive with the marker, never as a lone dot before it. */
  highlightDelay: 130,
  /** A short change of state (a fill, a knob, a lid). */
  state: 340,
  stateMax: 450,
  entranceMax: 600,
  /** Grid ↔ list: each card travels this long, the next one 30 ms later. */
  morph: 320,
  morphStagger: 30,
  /** A line drawn by dash. */
  draw: 220,
  hold: 760,
  problem: 1100,
  /** A fetch shorter than this never shows the loop (one push, then the result). */
  grace: 120,
  /** One turn of the arrows while a real fetch runs (the only loop of this part). */
  spin: 900,
  /** A new focus of the search field sweeps again only after this long. */
  focusGap: 1200,
  /** Items appearing together in a list: this much apart, the first few only. */
  listStagger: 70,
  listStaggerCount: 5,
  /** The card's add answers after the bag has received the product (its landing and settle). */
  bagSettle: 380,
} as const;

/** The only spring of this part (the lead's phase-1 review): a short, low swing. */
export const productSprings = { swing: { duration: 300, dampingRatio: 0.75 } } as const;

/** A hint about one favourite is good for this long: the rollback it announces arrives with the next render. */
export const FAVORITE_HINT_MS = 1500;

// ---- The favourite heart ---------------------------------------------------------------------------------------
// Event → state → motion → settle (HeartGlyph plays the motion):
//   added (the list now holds it)       → fill: the outline draws, the heart fills with one short elastic, rests full.
//   removed                             → empty: the fill drains with a small give, rests outlined.
//   the save failed, the list rolled back → rollback: back to what it was with a small refusal, no elastic.
//   a list cell reused for another product, a render, a refresh → nothing moves.
export type HeartMotion = "none" | "fill" | "empty" | "rollback";
export type HeartState = { item: string; on: boolean; motion: HeartMotion; seq: number; failUntil: number };
export type HeartEvent =
  | { type: "observe"; item: string; on: boolean; at: number }
  | { type: "failed"; at: number };

export const initialHeart = (item: string, on: boolean): HeartState => ({ item, on, motion: "none", seq: 0, failUntil: 0 });

export function heartReducer(state: HeartState, event: HeartEvent): HeartState {
  if (event.type === "failed") return { ...state, failUntil: event.at + FAVORITE_HINT_MS };
  if (event.item !== state.item) return { ...initialHeart(event.item, event.on), seq: state.seq };
  if (event.on === state.on) return state;
  const motion: HeartMotion = event.at <= state.failUntil ? "rollback" : event.on ? "fill" : "empty";
  return { ...state, on: event.on, motion, seq: state.seq + 1, failUntil: motion === "rollback" ? 0 : state.failUntil };
}

/** The favourites after a failed save of one of them: that product back to what it was, every other change kept. */
export function restoreFavorite(list: readonly string[], id: string, wasOn: boolean): string[] {
  const without = list.filter((item) => item !== id);
  return wasOn ? [...without, id] : without;
}

// ---- Quick add on a product card (box and badge) -----------------------------------------------------------------
// Event → state → motion → settle (AddGlyph plays the motion):
//   the product entered the cart (a real add) → accept: the lid closes on it, the plus becomes a drawn check (the
//     edit state). Played while the card is on screen; an add made behind a sheet or another screen plays when she
//     comes back to it, once.
//   the product left the cart                 → release: the check becomes the plus again.
//   press                                     → the badge answers under the finger; the sheet opens at once.
export type AddMotion = "none" | "accept" | "release";
export type AddState = { item: string; inCart: boolean; pending: boolean; motion: AddMotion; seq: number };
export type AddEvent = { type: "observe"; item: string; inCart: boolean; here: boolean };

export const initialAdd = (item: string, inCart: boolean): AddState => ({ item, inCart, pending: false, motion: "none", seq: 0 });

export function addReducer(state: AddState, event: AddEvent): AddState {
  if (event.item !== state.item) return { ...initialAdd(event.item, event.inCart), seq: state.seq };
  if (event.inCart !== state.inCart) {
    if (event.inCart && !event.here) return { ...state, inCart: true, pending: true };
    if (!event.here) return { ...state, inCart: event.inCart, pending: false };
    return { ...state, inCart: event.inCart, pending: false, motion: event.inCart ? "accept" : "release", seq: state.seq + 1 };
  }
  if (event.here && state.pending && state.inCart) return { ...state, pending: false, motion: "accept", seq: state.seq + 1 };
  return state;
}

/** How long the card waits before answering, so it never plays over the bag receiving the same product. */
export function afterBag(now: number, lastFlight: number) {
  if (!lastFlight) return 0;
  const quietAt = lastFlight + iconTiming.flight + productTiming.bagSettle;
  return Math.max(0, quietAt - now);
}

// ---- Bottom tab bar ---------------------------------------------------------------------------------------------
// Only the tab being chosen moves, once. Tapping the tab she is on, coming back to it from a screen opened over it, or
// the bar appearing again plays nothing; the launch (a real visit) plays the current tab only.
export type TabMotion = { last: string | null; tab: string | null; seq: number };
export type TabEvent = { type: "select"; tab: string | null } | { type: "enter" };

export const initialTabs = (tab: string | null): TabMotion => ({ last: tab, tab: null, seq: 0 });

export function tabReducer(state: TabMotion, event: TabEvent): TabMotion {
  if (event.type === "enter") return state.last ? { ...state, tab: state.last, seq: state.seq + 1 } : state;
  if (event.tab == null || event.tab === state.last) return state;
  return { last: event.tab, tab: event.tab, seq: state.seq + 1 };
}

/** The play number a tab's icon receives: its own selections only, never another tab's. */
export const tabPlay = (state: TabMotion, tab: string) => (state.tab === tab ? state.seq : 0);

// ---- «جلب آخر تعديل» -------------------------------------------------------------------------------------------
// Event → state → motion → settle (FetchGlyph plays the motion), from the preview controller's real phases:
//   checking / downloading / restarting begins → push: a short pull against the turn, then the arrows turn while the
//     fetch is really running (the only loop, stopped by the result, the background or leaving).
//   current or ready                           → done: the arrows finish on a symmetric angle, the dot becomes a check.
//   error                                      → failed: they stop with a small objection and a warning tint.
export type FetchPhase = "idle" | "checking" | "downloading" | "current" | "ready" | "restarting" | "error";
export type FetchMotion = "none" | "push" | "done" | "failed" | "stop";
export type FetchState = { spinning: boolean; motion: FetchMotion; seq: number };
export const fetchBusy = (phase: FetchPhase) => phase === "checking" || phase === "downloading" || phase === "restarting";
export const initialFetch = (phase: FetchPhase): FetchState => ({ spinning: fetchBusy(phase), motion: "none", seq: 0 });

export function fetchReducer(state: FetchState, phase: FetchPhase): FetchState {
  const busy = fetchBusy(phase);
  if (busy) return state.spinning ? state : { spinning: true, motion: "push", seq: state.seq + 1 };
  if (!state.spinning) return state;
  const motion: FetchMotion = phase === "error" ? "failed" : phase === "current" || phase === "ready" ? "done" : "stop";
  return { spinning: false, motion, seq: state.seq + 1 };
}

/** The next angle at which the arrows look as they did (they are the same after half a turn). */
export const restingTurn = (angle: number) => Math.ceil(angle / 180 - 1e-6) * 180 + 0;

// ---- Filters ----------------------------------------------------------------------------------------------------
// Event → state → motion → settle (FilterGlyph):
//   the sheet opens                → open: the knobs nudge, each its own way.
//   filters applied, none before   → tune: the knobs travel (different distances) to the tuned pose and stay there:
//                                    the steady sign that filters are on.
//   filters applied, others before → retune: a short travel out and back to the tuned pose.
//   applied without any filter     → open (a sort or a view chosen: the knobs only answer).
//   cleared                        → clear: the knobs glide back to the free pose.
export type FilterMotion = "none" | "open" | "tune" | "retune" | "clear";
export type FilterState = { active: number; open: boolean; applied: number; motion: FilterMotion; seq: number;
  /** The motion comes with the sheet closing over the icon: it starts once the sheet has gone (sheetClose ms). */
  afterSheet: boolean };
export type FilterEvent = { active: number; open: boolean; applied: number };
/** The changes sheet closes in this long (controls.tsx); a motion it would hide waits for it. */
export const sheetClose = 200;

export const initialFilters = (event: FilterEvent): FilterState => ({ ...event, motion: "none", seq: 0, afterSheet: false });

export function filterReducer(state: FilterState, event: FilterEvent): FilterState {
  const play = (motion: FilterMotion): FilterState => ({ ...event, motion, seq: state.seq + 1, afterSheet: state.open && !event.open });
  if (event.active === 0 && state.active > 0) return play("clear");
  if (event.applied !== state.applied) {
    if (event.active > 0 && state.active === 0) return play("tune");
    if (event.active > 0) return play("retune");
    return play("open");
  }
  if (event.active > 0 && state.active === 0) return play("tune");
  if (event.open && !state.open) return play("open");
  if (event.active !== state.active || event.open !== state.open) return { ...state, ...event, afterSheet: false };
  return state;
}

// ---- The flying thumbnail ---------------------------------------------------------------------------------------
export type Frame = { x: number; y: number; width: number; height: number };
/** Where the flying thumbnail's top-left corner ends, inside the root view, for a thumbnail of `size`.
 *  "drawing": the animated bag's own drawing was measured; the thumbnail's centre lands in the bag's body (a little
 *    below the drawing's middle, where things fall in), never in the middle of a button that also shows «السلة».
 *  "button": no drawing (the classic style): exactly as before, centred on the button, at its top edge. */
export function flightTarget(target: Frame, root: { left: number; top: number }, size: number, kind: "drawing" | "button") {
  const x = target.x - root.left + target.width / 2 - size / 2;
  if (kind === "button") return { x, y: target.y - root.top };
  return { x, y: target.y - root.top + target.height * 0.58 - size / 2 };
}

// ---- First visibility in a long list ----------------------------------------------------------------------------
// The catalogue tells which products are on screen (FlashList's viewable items) and the area where its rows are really
// seen (between its toolbar and the tab bar). A placeholder enters the first time it measures itself inside that area in
// a visit (BoxGlyph): FlashList's first report can list every row before placing them, and a viewable row can still
// sit behind the tab bar, so the report only asks the icons to measure themselves again (`version`), as does a scroll
// that has settled. Icons entering on the same report are staggered (the first few 70 ms apart, the rest with the last
// of them). Never off screen, never again on scrolling back.
export type Sight = ReturnType<typeof createSight>;
export type Area = { top: number; bottom: number };
export function createSight() {
  let visible = new Set<string>();
  let delays = new Map<string, number>();
  let version = 0;
  let claims = 0;
  let active = false;
  let list: Area = { top: 0, bottom: Number.POSITIVE_INFINITY };
  const listeners = new Set<() => void>();
  const emit = () => { version += 1; claims = 0; listeners.forEach((listener) => listener()); };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(ids: readonly string[]) {
      const next = new Set(ids);
      const fresh = ids.filter((id) => !visible.has(id));
      const changed = fresh.length > 0 || next.size !== visible.size || !active;
      active = true;
      if (!changed) return;
      delays = new Map();
      // The first few 70 ms apart; the rest arrive with the last of them (item 20 never waits 20 steps).
      fresh.forEach((id, index) => delays.set(id, Math.min(index, productTiming.listStaggerCount - 1) * productTiming.listStagger));
      visible = next;
      emit();
    },
    visible: (id: string) => visible.has(id),
    delay: (id: string) => delays.get(id) ?? 0,
    /** Covered (a sheet, another screen or tab): nothing enters until the list reports again. */
    clear() {
      visible = new Set();
      delays = new Map();
      active = false;
      emit();
    },
    /** A scroll has settled: icons that have not entered yet measure themselves again. */
    tick() { if (active) emit(); },
    version: () => version,
    active: () => active,
    /** Where the list's rows are seen in the window (below its toolbar, the list's own bottom). */
    setList(top: number, bottom: number) { list = { top, bottom }; },
    /** The visible area, also above the tab bar and inside the window. */
    area(windowHeight: number, tabBarTop = Number.POSITIVE_INFINITY): Area {
      return { top: Math.max(0, list.top), bottom: Math.min(list.bottom, tabBarTop, windowHeight) };
    },
    /** The delay of the next icon entering on this report. */
    nextDelay() {
      const delay = Math.min(claims, productTiming.listStaggerCount - 1) * productTiming.listStagger;
      claims += 1;
      return delay;
    },
  };
}

/** The catalogue's list (CatalogScreen sets it; the products' icons read it). */
export const catalogueSight = createSight();

/** Whether a measured icon is seen: at least 60% of it inside the area. */
export function inArea(top: number, height: number, area: Area) {
  if (height <= 0) return false;
  return Math.min(area.bottom, top + height) - Math.max(area.top, top) >= height * 0.6;
}

/** One measurement of a list icon. Two measurements `settleGap` apart must agree (a list still placing its rows moves
 *  them); then it enters if it is seen, and waits for the next report or settled scroll if not. */
export const settleGap = 120;
export function sightCheck(previous: number | null, top: number, height: number, area: Area): "enter" | "skip" | "again" {
  if (previous === null || Math.abs(top - previous) >= 2) return "again";
  return inArea(top, height, area) ? "enter" : "skip";
}

// ---- The catalogue's place across grid ↔ list ----------------------------------------------------------------------
// The list reports the rows on screen; the first product on screen stays first when the number of columns changes (the
// list is rebuilt from that row), and the sight above learns what is visible while the catalogue is on screen.
export type ListPlace = ReturnType<typeof createListPlace>;
export function createListPlace(sight: Sight, columns = 1, startHere = true) {
  let anchor = 0;
  let seen: string[] = [];
  // A list mounted under another tab or a sheet reports its rows before it learns that: it starts as it was mounted.
  let here = startHere;
  let perRow = columns;
  return {
    /** FlashList's viewable rows: their index and the products in them. */
    viewable(rows: readonly { index: number | null | undefined; ids: readonly string[] }[]) {
      seen = rows.flatMap((row) => [...row.ids]);
      const first = rows.reduce((lowest, row) => (row.index == null ? lowest : Math.min(lowest, row.index)), Number.POSITIVE_INFINITY);
      if (Number.isFinite(first)) anchor = first * perRow;
      if (here) sight.set(seen);
    },
    /** On screen (not under a sheet or another screen): the sight follows the list; else nothing counts as visible. */
    setHere(next: boolean) {
      here = next;
      if (here) sight.set(seen); else sight.clear();
    },
    setColumns(next: number) { perRow = Math.max(1, next); },
    /** The row a list rebuilt with `columns` per row starts at (undefined for an empty list). */
    startRow(columns: number, rowCount: number) {
      return rowCount ? Math.min(rowCount - 1, Math.floor(anchor / Math.max(1, columns))) : undefined;
    },
    anchor: () => anchor,
  };
}
