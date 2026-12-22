// The change-only catalogue sync, the app's merge engine (catalogue-delta spec §10.1, as corrected by §20.1 and §21).
//
// The phone keeps the catalogue of her last sync as cards by group key (`f:<family>` or `s:<product>`), their order and
// the top-level keys. Each sync answers with what changed since her cursor, and this file merges it in:
// - a complete set (`complete: true`: first sync, another account or team, a restore, a recovery) replaces every card;
// - otherwise the returned `cards` replace theirs, `removed` keys go, `patches` set only the fields they carry (§20.1:
//   a margin change, a tier revision or a store-wide offer never re-sends whole cards), and the lanes patch in place:
//   `remaining` (limited offers' counts, on cards, options and the daily deals, §21.2), `stock` (options' `available`),
//   `labels` (the availability labels, §7 and §21.3);
// - `top` replaces the top-level keys, `top_patch` only the keys it names (§21.1);
// - the order: a complete set takes `order`; a delta puts each moved card after its `after` predecessor; a card with no
//   place or an `order_hash` that differs asks for the order (`p_page: 'order'`, applyOrder).
// Nothing is copied that did not change: an unchanged product keeps its object (the screens' WeakMaps and the copy on
// the phone compare by identity), and an answer that changes nothing returns the very same catalogue object. There is
// no JSON round trip of the catalogue anywhere here (memory on Android).
//
// The rules are the server tests' reference client's (tests/support/catalogue-sync-client.cjs), which assembles every
// viewer's catalogue from answers and compares it with a fresh full read on the real migration chain; the app's test
// (tests/catalogue-sync-merge.test.ts) runs random answers through both. Pure, erasable TypeScript: tests import it.
import type { Catalog, Product } from "../model.ts";
import { flagOpenPrice, openProfitIds } from "../storefront/priceGuidance.ts";
import { sha256Hex } from "./sha256.ts";

/** A field patch block: the field names, then rows `[group key, card id | null, value per field…, [option rows]]`; an
 *  option row is `[option id, value per field…]`. A value `"~"` deletes the field, `{"$": hash}` is `dict[hash]`. */
export type PatchBlock = { f: string[]; r: unknown[][] };
export type LabelLane = {
  checked_at?: string; all?: boolean; dict?: Record<string, unknown>; set?: Record<string, string>; del?: string[];
  multi_provinces?: unknown[];
};
export type SyncAnswer = {
  schema?: number; mode?: "delta" | "full" | "wait"; complete?: boolean; reason?: string; retry_ms?: number;
  page?: string | null; cursor?: string | null; server_time?: string; next_change_at?: string | null;
  cards?: Product[]; removed?: string[]; patches?: PatchBlock[]; dict?: Record<string, unknown>;
  after?: Record<string, string | null>; order_hash?: string; order?: string[];
  /** With `mode: 'wait'`: the nearest keys before each of its cards that may have appeared or moved, null at the start
   *  (a server from 20261222230000 on). */
  place?: Record<string, (string | null)[]>;
  /** With `mode: 'wait'`: where this answer's narrow part ends (the same servers). Given back with the next ask (sync.ts
   *  narrowSuffix), what it already carried is not sent again. */
  since?: string;
  top?: Record<string, unknown>; top_patch?: Record<string, unknown>;
  remaining?: Record<string, number>; stock?: Record<string, boolean>; labels?: LabelLane;
};
/** The availability labels kept with the catalogue (the shape of marketer_availability_catalogue). */
export type LabelState = { checked_at?: string; products: Record<string, unknown>; multi_provinces: unknown[] };
export type CatalogueState = {
  catalog: Catalog;
  byKey: Map<string, Product>;
  order: string[];
  top: Record<string, unknown>;
  /** Opaque to the app; null: the next sync downloads a complete set. */
  cursor: string | null;
  /** null: no labels lane yet (an older server, or never synced). */
  labels: LabelState | null;
  /** The earliest future offer, campaign or collection boundary she sees (a foreground timer syncs then). */
  nextChangeAt: string | null;
  /** The server's order hash this very `order` was last found equal to (absent: never checked). An answer that moves
   *  nothing and names the same hash is not hashed again (sha256 of ~190 KB in JS stalls Hermes, which has no JIT). */
  orderHash?: string | null;
  /** Only during a wide event's wait (sync.ts): the page that was not ready, asked right after the first one next time,
   *  and her copy as it was at `cursor`. The waits' narrow parts go on the state on screen; the answer that ends the
   *  wait is what changed since `cursor`, so it goes on that copy: a value that went back meanwhile is not named in it.
   *  `since`: the narrow part on screen is complete up to there; `missing`: the group keys of the cards the server named
   *  that she still lacks, asked for by name (NarrowResult); `unplaced`: those of them that came and had no place on her
   *  screen, asked again only once a card was added to it. */
  wait?: { page: number; from: CatalogueState; since?: string; missing?: string[]; unplaced?: string[] };
};
export type MergeResult = {
  state: CatalogueState; needCards: string[]; needsOrder: boolean; changed: boolean;
  /** The group key each id of `needCards` was asked for (sync.ts checks that the server returned or removed it). */
  needKeys: Record<string, string>;
  /** With `checkHash: false`: the server's order hash the new order must still be checked against (sync.ts does it off
   *  the JS thread, then calls checkedOrder); null when there is none or this very order was already found equal to it. */
  orderCheck: string | null;
};
/** `missing`: the cards the wait answer (or one before it) named that she lacks: a card with no place, or a patch that
 *  does not fit what she holds. `stranded`: a product was kept in its old card for want of its new one's place, so that
 *  card is not yet as the server has it and must be sent again. */
export type NarrowResult = MergeResult & { missing: string[]; stranded: boolean };
/** `retry`: a wait's narrow parts (applyNarrow), sent again every 2-3 s: what comes equal to what she holds keeps its
 *  objects. Not on a delta or a complete set, where the deep comparison costs and finds nothing. */
export type ApplyOptions = { checkHash?: boolean; retry?: boolean };

export const gkey = (card: Pick<Product, "id" | "family">) => (card.family ? "f:" + card.family.id : "s:" + card.id);
export const orderHash = (order: readonly string[]) => sha256Hex(order.join(",")).slice(0, 16);

const emptyCatalog = (): Catalog => ({ categories: [], products: [], provinces: [], areas: [] });
export const emptyState = (): CatalogueState => ({
  catalog: emptyCatalog(), byKey: new Map(), order: [], top: {}, cursor: null, labels: null, nextChangeAt: null,
});

const withoutProducts = (catalog: Record<string, unknown>) => {
  const { products: _products, ...rest } = catalog;
  return rest;
};

/** A catalogue restored from the copy on the phone (or read the old way) as a sync state that keeps its objects. */
export function stateFromCatalog(catalog: Catalog, cursor: string | null, labels: LabelState | null, nextChangeAt: string | null = null): CatalogueState {
  const byKey = new Map<string, Product>();
  const order: string[] = [];
  for (const product of catalog.products) {
    const key = gkey(product);
    if (byKey.has(key)) continue;
    byKey.set(key, product);
    order.push(key);
  }
  return { catalog, byKey, order, top: withoutProducts(catalog as unknown as Record<string, unknown>), cursor, labels, nextChangeAt };
}

// ---- Field patches ----

const isRef = (v: unknown): v is { $: string } =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && typeof (v as { $?: unknown }).$ === "string";
const resolve = (v: unknown, dict: Record<string, unknown>) => (isRef(v) ? dict[v.$] : v);
function setFields(target: Record<string, unknown>, values: unknown[], fields: string[], dict: Record<string, unknown>) {
  for (let i = 0; i < fields.length; i++) {
    if (values[i] === "~") delete target[fields[i]];
    else target[fields[i]] = resolve(values[i], dict);
  }
}
/** One patch row on the card held under its key: the patched copy, or null when the row does not fit (another card id,
 *  other options): the card is then fetched whole. */
function patchOne(card: Product | undefined, row: unknown[], fields: string[], dict: Record<string, unknown>): Product | null {
  const id = row[1] === null ? String(row[0]).slice(2) : row[1];
  if (!card || card.id !== id) return null;
  const out = { ...card } as Record<string, unknown>;
  setFields(out, row.slice(2, 2 + fields.length), fields, dict);
  const opts = row.length > 2 + fields.length ? row[2 + fields.length] as unknown[][] : null;
  if (opts || card.options) {
    if (!opts || !card.options || opts.length !== card.options.length) return null;
    const options = [];
    for (let i = 0; i < card.options.length; i++) {
      const o = card.options[i];
      if (o.id !== opts[i][0]) return null;
      const x = { ...o } as Record<string, unknown>;
      setFields(x, opts[i].slice(1), fields, dict);
      options.push(x);
    }
    out.options = options;
  }
  return out as unknown as Product;
}

// ---- Lanes ----

const OFFER_FIELDS = ["offer", "free_offer", "deal_offer"] as const;
/** The remaining and stock lanes on one card: a copy only when something applies, else the same object. */
function laneCard(card: Product, remaining: Record<string, number>, stock: Record<string, boolean>, hasRemaining: boolean, hasStock: boolean): Product {
  const one = <T extends Record<string, unknown>>(x: T): T => {
    let y: T | null = null;
    if (hasRemaining) for (const field of OFFER_FIELDS) {
      const o = x[field] as { id?: unknown; remaining?: unknown } | null | undefined;
      if (o && typeof o === "object" && typeof o.id === "string" && o.id in remaining && o.remaining !== remaining[o.id]) {
        (y ??= { ...x })[field as keyof T] = { ...o, remaining: remaining[o.id] } as T[keyof T];
      }
    }
    if (hasStock && "available" in x && typeof x.id === "string" && x.id in stock && x.available !== stock[x.id]) {
      (y ??= { ...x })["available" as keyof T] = stock[x.id] as T[keyof T];
    }
    return y ?? x;
  };
  let out = one(card as unknown as Record<string, unknown>) as unknown as Product;
  if (card.options) {
    let changed = false;
    const options = card.options.map((o) => { const p = one(o as unknown as Record<string, unknown>); if (p !== (o as unknown)) changed = true; return p; });
    if (changed) { if (out === card) out = { ...card }; out.options = options as unknown as Product["options"]; }
  }
  return out;
}
/** The remaining lane on the top-level keys (§21.2): every object there with an offer id of the lane and a `remaining`
 *  field takes the lane's count, never below 0 (as daily_deals shows it). The same object when nothing applies. */
function topLane<T>(value: T, remaining: Record<string, number>): T {
  if (Array.isArray(value)) {
    let changed = false;
    const y = value.map((v) => { const w = topLane(v, remaining); if (w !== v) changed = true; return w; });
    return (changed ? y : value) as T;
  }
  if (!value || typeof value !== "object") return value;
  const x = value as Record<string, unknown>;
  let y = x;
  for (const [k, v] of Object.entries(x)) {
    const w = topLane(v, remaining);
    if (w !== v) { if (y === x) y = { ...x }; y[k] = w; }
  }
  if (typeof x.id === "string" && x.id in remaining && "remaining" in x) {
    const r = Math.max(0, Number(remaining[x.id]));
    if (x.remaining !== r) { if (y === x) y = { ...x }; y.remaining = r; }
  }
  return y as T;
}

// ---- Labels ----

function mergeLabels(held: LabelState | null, lane: LabelLane): LabelState {
  const dict = lane.dict ?? {};
  const products: Record<string, unknown> = lane.all || !held ? {} : { ...held.products };
  for (const id of lane.del ?? []) delete products[id];
  for (const [id, k] of Object.entries(lane.set ?? {})) products[id] = dict[k];
  const checked = lane.checked_at ?? held?.checked_at;
  return {
    ...(checked !== undefined ? { checked_at: checked } : {}),
    products,
    multi_provinces: lane.multi_provinces ?? held?.multi_provinces ?? [],
  };
}

// ---- Applying a sync ----

const sameList = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));
/** Whether two values as the server sends them (JSON: cards, the top-level keys, the labels) are equal throughout. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  const keys = Object.keys(x);
  if (keys.length !== Object.keys(y).length) return false;
  for (const k of keys) if (!Object.prototype.hasOwnProperty.call(y, k) || !same(x[k], y[k])) return false;
  return true;
}

/** The pages of one sync (or one repair page), applied together once the last page arrived. */
export function applyAnswers(state: CatalogueState, answers: SyncAnswer[], options: ApplyOptions = {}): MergeResult {
  const first = answers[0], last = answers[answers.length - 1];
  const complete = !!first?.complete;
  let byKey = state.byKey;
  let owned = false;
  const write = () => { if (!owned) { byKey = complete ? new Map() : new Map(state.byKey); owned = true; } return byKey; };
  // The keys set by this answer: on a wait retry, one equal to the card she holds keeps the held object (below).
  const touched = new Set<string>();
  const put = (k: string, card: Product) => { write().set(k, card); touched.add(k); };
  if (complete) write();
  let cardsChanged = complete;
  const needCards = new Set<string>();
  const needKeys: Record<string, string> = {};
  const returned: string[] = [];
  const removed = new Set<string>();
  const after: Record<string, string | null> = {};
  const remaining: Record<string, number> = {};
  const stock: Record<string, boolean> = {};
  let top = state.top;
  let hash: string | null = null;
  let order: string[] | null = null;
  let labels = state.labels;
  let topChanged = false;
  for (const a of answers) {
    if (a.labels) labels = mergeLabels(labels, a.labels);
    const dict = a.dict ?? {};
    for (const card of a.cards ?? []) {
      const k = gkey(card);
      put(k, card);
      cardsChanged = true;
      returned.push(k);
      removed.delete(k);
    }
    for (const block of a.patches ?? []) for (const row of block.r) {
      const k = String(row[0]);
      const patched = patchOne(byKey.get(k), row, block.f, dict);
      if (patched) { put(k, patched); cardsChanged = true; }
      else {
        const id = row[1] === null ? k.slice(2) : String(row[1]);
        needCards.add(id);
        needKeys[id] = k;
      }
    }
    for (const k of a.removed ?? []) {
      if (byKey.has(k)) { write().delete(k); cardsChanged = true; }
      removed.add(k);
    }
    Object.assign(after, a.after ?? {});
    Object.assign(remaining, a.remaining ?? {});
    Object.assign(stock, a.stock ?? {});
    if (a.top) { top = withoutProducts(a.top); topChanged = true; }
    if (a.top_patch) { top = { ...top, ...withoutProducts(a.top_patch) }; topChanged = true; }
    if (a.order_hash) hash = a.order_hash;
    if (a.order) order = a.order;
  }
  const hasRemaining = Object.keys(remaining).length > 0, hasStock = Object.keys(stock).length > 0;
  if (hasRemaining || hasStock) {
    for (const [k, card] of byKey) {
      const next = laneCard(card, remaining, stock, hasRemaining, hasStock);
      if (next !== card) { put(k, next); cardsChanged = true; }
    }
  }
  if (hasRemaining) {
    const next = topLane(top, remaining);
    if (next !== top) { top = next; topChanged = true; }
  }
  // Top-level keys and labels a wait retry sends again as she holds them keep their objects: it changes nothing. The
  // labels lane's `checked_at` is the time of the call: alone, it is noted on the labels she holds, no new object.
  if (options.retry && topChanged && same(top, state.top)) { top = state.top; topChanged = false; }
  if (options.retry && labels !== state.labels && labels && state.labels
    && same(labels.products, state.labels.products) && same(labels.multi_provinces, state.labels.multi_provinces)) {
    if (labels.checked_at !== undefined) state.labels.checked_at = labels.checked_at;
    labels = state.labels;
  }
  // Open profits (priceGuidance.flagOpenPrices) follow the top-level price guidance: re-flag every card when its open
  // list changed, else only the cards that arrived or were patched (a server card never carries the flag).
  const open = openProfitIds(top as Catalog);
  const guidanceChanged = !sameList(openProfitIds(state.top as Catalog) ? [...openProfitIds(state.top as Catalog)!] : undefined, open ? [...open] : undefined);
  if (cardsChanged || guidanceChanged) {
    for (const [k, card] of byKey) {
      if (!guidanceChanged && state.byKey.get(k) === card) continue;
      const flagged = flagOpenPrice(card, open);
      if (flagged !== card) put(k, flagged);
    }
  }
  // A card a wait retry sends again (or patches) exactly as she holds it keeps the held object, and when every card does,
  // the very same map: unchanged cards keep their identity for the screens' WeakMaps, and nothing is re-rendered.
  if (options.retry && owned && !complete) {
    let all = byKey.size === state.byKey.size;
    for (const k of touched) {
      const held = state.byKey.get(k), now = byKey.get(k);
      if (now === held) continue;
      if (held && now && same(now, held)) byKey.set(k, held);
      else all = false;
    }
    if (all) { byKey = state.byKey; owned = false; }
  }
  let needsOrder = false;
  let nextOrder: string[];
  if (complete) {
    nextOrder = order ?? [];
  } else {
    const moved = new Set([...returned.filter((k) => k in after), ...removed]);
    const kept = moved.size || cardsChanged ? state.order.filter((k) => !moved.has(k) && byKey.has(k)) : state.order;
    nextOrder = kept.length === state.order.length ? state.order : kept;
    const pending = [...new Set(returned.filter((k) => k in after))];
    const placed = new Set(nextOrder);
    if (pending.length) {
      nextOrder = [...nextOrder];
      for (let progress = true; pending.length && progress;) {
        progress = false;
        for (let i = 0; i < pending.length; i++) {
          const k = pending[i], before = after[k];
          if (before !== null && !placed.has(before)) continue;
          nextOrder.splice(before === null ? 0 : nextOrder.indexOf(before) + 1, 0, k);
          placed.add(k);
          pending.splice(i--, 1);
          progress = true;
        }
      }
    }
    if (pending.length) needsOrder = true;
    for (const k of returned) if (!placed.has(k)) needsOrder = true;
  }
  if (nextOrder.length !== byKey.size || nextOrder.some((k) => !byKey.has(k))) needsOrder = true;
  const known = nextOrder === state.order ? state.orderHash ?? null : null;
  let orderCheck = hash && hash !== known ? hash : null;
  let verified = known;
  if (orderCheck && options.checkHash !== false) {
    if (orderHash(nextOrder) === orderCheck) verified = orderCheck;
    else needsOrder = true;
    orderCheck = null;
  }
  const orderChanged = !sameList(nextOrder, state.order);
  if (!orderChanged) nextOrder = state.order;
  const catalogChanged = owned || orderChanged || topChanged;
  const catalog = catalogChanged
    ? { ...top, products: nextOrder.map((k) => byKey.get(k)).filter((p): p is Product => !!p) } as unknown as Catalog
    : state.catalog;
  const cursor = last && last.cursor !== undefined ? last.cursor : state.cursor;
  const nextChangeAt = first && "next_change_at" in first ? first.next_change_at ?? null : state.nextChangeAt;
  return {
    state: { catalog, byKey, order: nextOrder, top, cursor, labels, nextChangeAt, orderHash: verified },
    needCards: [...needCards],
    needKeys,
    needsOrder,
    changed: catalogChanged || labels !== state.labels,
    orderCheck,
  };
}

/** The pages of a sync that ended in a wide event's `mode: 'wait'` (doc §19.2: the wide page is not ready yet), applied
 *  as narrow parts that keep her cursor and her next boundary: the cards she holds are replaced, the patches that fit,
 *  `removed`, the top-level keys, the lanes and the labels. A card with a `place` goes right after the nearest card before
 *  it that she holds, so a product shown again during the event is back with this answer (acceptance, 22 December 2026).
 *  A card she lacks with no place (an earlier server, or one that could not read the order now) waits for the answer that
 *  ends the wait (it comes again with its place), and so does a patch that does not fit: nothing here asks the server
 *  (no `cards:`, never the order, which the wide event's slots throttle). The same call is asked again later, from the
 *  same cursor, and its answer sends all of it again.
 *  A product that changed key in these answers, its new card without a place, (it joined or left a family: a card she lacks holds it, and its old key
 *  is removed or its old family card comes back without it) keeps its place in its old card until the answer that ends
 *  the wait, so no product the server still offers disappears meanwhile (nor for good when the waits end). Everything
 *  else in that card applies at once (review of the app, acceptance round 5: a sibling's hide and price waited for the
 *  whole wait): a replaced family card is the server's new card plus the held options that wait, and a removed one keeps
 *  only those. A product hidden (removed with no card anywhere) goes at once. */
export function applyNarrow(state: CatalogueState, answers: SyncAnswer[]): NarrowResult {
  const idsOf = (card: Product) => [card.id, ...(card.options ?? []).map((o) => o.id)];
  // The last answer (the wait) carries the narrow part of every page, and the places. A card goes after the nearest key
  // before it that is on her screen or comes with it: one the event itself will bring is not there yet.
  const last = answers[answers.length - 1];
  const places = last?.place ?? {};
  const leaving = new Set(last?.removed ?? []);
  const before = new Map<string, string | null | undefined>((last?.cards ?? []).map(gkey).filter((k) => places[k]).map((k) => [k, undefined]));
  // A neighbour that comes with it is placed first. A stack of its own: products published together are each other's
  // neighbours by the thousand, more than calls inside one another can hold.
  const seen = new Set<string>();
  const place = (key: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    const stack = [{ key, i: 0 }];
    while (stack.length) {
      const top = stack[stack.length - 1], near = places[top.key];
      if (top.i >= near.length) { stack.pop(); continue; }
      const p = near[top.i];
      if (p !== null && before.has(p) && !seen.has(p)) { seen.add(p); stack.push({ key: p, i: 0 }); continue; }
      if (p === null || (before.has(p) ? before.get(p) !== undefined : state.byKey.has(p) && !leaving.has(p))) { before.set(top.key, p); stack.pop(); }
      else top.i++;
    }
  };
  const after: Record<string, string | null> = {};
  for (const k of before.keys()) { place(k); const at = before.get(k); if (at !== undefined) after[k] = at; }
  const fits = (card: Product) => state.byKey.has(gkey(card)) || gkey(card) in after;
  // The products of the cards she lacks, which wait for their place.
  const waiting = new Set<string>();
  for (const a of answers) for (const card of a.cards ?? []) if (!fits(card)) for (const id of idsOf(card)) waiting.add(id);
  // The card to hold under `key` during the wait when replacing it by `next` (or removing it, without `next`) would drop
  // one of those products; undefined when nothing waits in it (the change applies as sent).
  const keep = (key: string, next?: Product): Product | undefined => {
    const held = state.byKey.get(key);
    if (!held || !waiting.size) return undefined;
    const kept = new Set(next ? idsOf(next) : []);
    const stranded = new Set(idsOf(held).filter((id) => waiting.has(id) && !kept.has(id)));
    if (!stranded.size) return undefined;
    const options = (held.options ?? []).filter((o) => stranded.has(o.id));
    // A single product: its card as it was.
    if (!options.length) return next ? undefined : held;
    if (next) return { ...next, options: [...(next.options ?? []), ...options] };
    if (options.length === held.options!.length) return held;
    if (stranded.has(held.id)) return { ...held, options };
    // The family's card is its first remaining product's document named after the family (as the server builds it).
    const { option_value: _value, option_swatch: _swatch, available: _available, ...doc } = options[0];
    return { ...held, ...doc, name: held.name, family: held.family, options } as Product;
  };
  let stranded = false;
  const narrow = answers.map(({ cards, patches, dict, removed, top, top_patch, remaining, stock, labels }): SyncAnswer => {
    const out: Product[] = [];
    for (const card of cards ?? []) if (fits(card)) {
      const kept = keep(gkey(card), card);
      stranded ||= !!kept;
      out.push(kept ?? card);
    }
    const gone: string[] = [];
    for (const key of removed ?? []) {
      const held = keep(key);
      stranded ||= !!held;
      if (!held) gone.push(key);
      else if (held !== state.byKey.get(key)) out.push(held);
    }
    return { cards: out, patches, dict, removed: gone, top, top_patch, remaining, stock, labels };
  });
  if (narrow.length) narrow[narrow.length - 1].after = after;
  const r = applyAnswers(state, narrow, { checkHash: false, retry: true });
  // Only the wait answer names cards to ask for: what a ready page's event shows comes with the end of the event.
  const unfit = new Set(Object.values(r.needKeys)), settled = new Set(last?.removed ?? []), named = new Set<string>();
  const note = (key: string, here: boolean) => { if (here) { settled.add(key); named.delete(key); } else if (!settled.has(key)) named.add(key); };
  for (const card of last?.cards ?? []) note(gkey(card), fits(card));
  for (const block of last?.patches ?? []) for (const row of block.r) note(String(row[0]), !unfit.has(String(row[0])));
  const missing = [...new Set([...(state.wait?.missing ?? []).filter((key) => !settled.has(key)), ...named])];
  return {
    ...r, missing, stranded, state: { ...r.state, cursor: state.cursor, nextChangeAt: state.nextChangeAt },
    needCards: [], needKeys: {}, needsOrder: false, orderCheck: null,
  };
}

/** The answer of `p_page: 'order'`: her full card order. Keys it does not list go; keys the phone lacks are returned in
 *  `missing` (as card ids) for one `cards:` call. */
export function applyOrder(state: CatalogueState, answer: { order: string[] }): { state: CatalogueState; missing: string[] } {
  const listed = new Set(answer.order);
  const byKey = new Map([...state.byKey].filter(([k]) => listed.has(k)));
  const missing = answer.order.filter((k) => !byKey.has(k)).map((k) => k.slice(2));
  const products = answer.order.map((k) => byKey.get(k)).filter((p): p is Product => !!p);
  const catalog = { ...state.top, products } as unknown as Catalog;
  return { state: { ...state, byKey, order: answer.order, catalog, orderHash: null }, missing };
}

/** The result of an order hash checked by the caller (`checkHash: false`): equal, the state remembers it; else the order
 *  is asked for. */
export function checkedOrder(result: MergeResult, actual: string): MergeResult {
  if (!result.orderCheck) return result;
  if (actual.slice(0, 16) !== result.orderCheck) return { ...result, needsOrder: true, orderCheck: null };
  return { ...result, state: { ...result.state, orderHash: result.orderCheck }, orderCheck: null };
}
