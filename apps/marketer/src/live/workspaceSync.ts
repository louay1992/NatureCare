// How the marketer workspace stays fresh without reloading all of it (performance plan, PR 2).
//
// Before: every 30 s on «الرئيسية» and «طلباتي», on every return to the app and on every notification, App reloaded the
// whole workspace (the 8.5 MB catalogue, every page of her orders, 17 calls) and Shell's single `updatedAt` re-read every
// side panel with it; each load was written to the phone again. Measured on 5,200 products and 650 orders: 54 calls and
// 28.55 MB per 100 s idle, 9.51 MB per return to the app.
//
// Now a sync is light: her session, her profile (both keep revocation detection) and the first page of her orders merged
// by id. Owner decisions of 19 December 2026 (plan §5, option A of item 5): there is no fixed 60 s cycle. A sync runs on
// events (opening the app, a return after RESUME_MIN_AWAY, the connection coming back, pull to refresh and «إعادة
// المحاولة», an arriving notification), plus one safety cycle every SYNC_INTERVAL (15 minutes ±20%) only while the app is
// in the foreground. There is no periodic full catalogue reload at all: the catalogue is read on first entry, pull to
// refresh, «إعادة المحاولة», an offer boundary and a role change. Until the catalogue delta lands (it ships with this
// change), a price or product changed on the server reaches a marketer who keeps the app open at the next of those; prices
// stay authoritative at quote and submit (p_revision, the outbox). The full order history is read at most every
// ORDERS_FULL_EVERY from a light sync. Each part of the screen follows its own lane, with no timer of its own: every sync
// refreshes every lane.
//
// Everything here is pure (or takes its storage), so the tests drive it directly; App.tsx and Shell.tsx carry it out.
import type { Catalog, Order } from "./model";
import type { WorkspaceReloadOptions } from "./workspaceLoad";
import type { NotificationDestination } from "./storefront/notificationDestination";
import { labelLifetime } from "./storefront/availabilityRefresh.ts";
import { emptyState, stateFromCatalog, type CatalogueState, type LabelState } from "./catalogueSync/merge.ts";

/** The safety cycle, only while the app is in the foreground: 15 minutes ±20% per cycle, backing off to 30 minutes on
 *  failure (and back to 15 after a success). The connection coming back (connection.ts) syncs within 0–5 s. Offline it
 *  is also the fallback check for a server that stopped answering while the network stayed up (NetInfo sees no change
 *  then); the connection events replaced the 15 s offline probe. */
export const SYNC_INTERVAL = { base: 15 * 60_000, max: 30 * 60_000, jitter: 0.2, onlineDelay: 5_000 };
/** An order whose send reply was lost: its orders are read again from 12 s, backing off to 2 minutes, until it is confirmed. */
export const SEND_CONFIRMATION = { base: 12_000, max: 120_000, jitter: 0.2, onlineDelay: 5_000 };
/** Orders kept on the phone (outbox.ts) are sent again from 15 s, backing off to 5 minutes ±20%, and never while the
 *  connection is down: they also go at once when the connection comes back, the app returns, or she taps «إعادة المحاولة».
 *  It was every 15 s with no backoff and no jitter, offline included, so every phone retried in step after an outage. */
export const OUTBOX_RETRY = { base: 15_000, max: 5 * 60_000, jitter: 0.2, onlineDelay: 5_000 };
/** An offer boundary (an offer ending on the phone's clock) reads the catalogue after a random 0–30 s, so the apps open at
 *  that moment do not all read it in the same second (review of 19 December 2026). */
export const OFFER_BOUNDARY_SPREAD = 30_000;
export const offerBoundaryDelay = (random: () => number = Math.random) =>
  Math.floor(Math.min(0.99999, Math.max(0, random())) * OFFER_BOUNDARY_SPREAD);
/** The full order history (every page) is read again at most this often by a light sync, which otherwise reads only the
 *  first page (an order notification behind it reads the full history at once; pull to refresh always does). */
export const ORDERS_FULL_EVERY = 60 * 60_000;
/** A return to the app syncs when she was away this long, or when the last successful sync is a whole cycle old (so a run
 *  of short trips cannot hold off the safety cycle, which starts again from zero on every return). */
export const RESUME_MIN_AWAY = 60_000;
/** Labels that did not change are written to the phone again at most once per safety cycle. */
export const LABELS_COPY_EVERY = SYNC_INTERVAL.base;

const due = (at: number | undefined, every: number, now: number) => at === undefined || now < at || now - at >= every;

// ---- What a reload reads ----

/** In memory per account (the time of the last full order history), plus the day of the last installation report, which
 *  is also kept on the phone in `sync.<owner>` so it runs once per app version per day across launches. The catalogue
 *  has no time here: nothing reads it on a clock any more. */
export type SyncCursors = { ordersAt?: number; installed?: { key: string; day: string } };
/** `sync`: the catalogue delta of a light sync (catalogue_sync with her cursor, about 150 bytes when nothing changed;
 *  on a server without it, the catalogue on screen is kept). `read`: an explicit reload, also the delta, or the old full
 *  read on a server without it. */
export type ReadPlan = { catalogue: "read" | "sync"; orders: "full" | "page" };
type OnScreen = { catalog: boolean; orders: boolean; kept?: number };

/** A light sync of a workspace already on screen (and confirmed by the server, not the copy kept on the phone) asks the
 *  catalogue delta only, unless it asks for the catalogue (an offer boundary), and reads only the first page of orders
 *  between full reads. Every other reload (first entry, pull to refresh, «إعادة المحاولة», a role change) reads
 *  everything, as before (the catalogue part of it is also the delta since the change-only sync, catalogueSync/). */
export function planWorkspaceRead(request: WorkspaceReloadOptions | undefined,
  state: { cursors: SyncCursors; shown: OnScreen; hasSnapshot: boolean }, now: number): ReadPlan {
  const light = !!request?.light && state.hasSnapshot && state.shown.catalog && state.shown.orders && state.shown.kept === undefined;
  if (!light) return { catalogue: "read", orders: "full" };
  return {
    catalogue: request?.catalogue ? "read" : "sync",
    orders: due(state.cursors.ordersAt, ORDERS_FULL_EVERY, now) ? "full" : "page",
  };
}

/** The cursors after a read that started at `now`: the order history moves only when it was read in full and arrived. */
export function afterWorkspaceRead(cursors: SyncCursors, plan: ReadPlan, arrived: { catalogue: boolean; orders: boolean }, now: number): SyncCursors {
  return plan.orders === "full" && arrived.orders ? { ...cursors, ordersAt: now } : { ...cursors };
}

/** What the copy on the phone holds of a catalogue state (App save()). While a wide event waits, the screen is ahead of
 *  the cursor. The products stay as she sees them: the delta since the cursor names every product touched since. It
 *  compares the top-level keys (basket tiers, daily deals, collections) with their value at the cursor and does not name
 *  one that went back to it, so those are kept as they were at the cursor: a tier that ended before a relaunch otherwise
 *  stayed in her cart for good. The first answer after the relaunch brings them as they are. */
export function copyAtCursor(state: CatalogueState): CatalogueState {
  const from = state.wait?.from;
  return from && from.cursor !== null ? { ...state, catalog: { ...from.catalog, products: state.catalog.products } } : state;
}

/** The copy on the phone is written only when what it holds changed: compared by identity, since a kept catalogue, an
 *  unchanged order list (shareOrders) and an unchanged profile are the very objects already saved. */
export function unchangedWorkspace(saved: Readonly<Record<string, unknown>> | undefined, next: Readonly<Record<string, unknown>>) {
  if (!saved) return false;
  const keys = new Set([...Object.keys(saved), ...Object.keys(next)]);
  for (const key of keys) if (saved[key] !== next[key]) return false;
  return true;
}

/** The first page of her orders, as api.ts `orderPage` reads it. */
export type OrderPage = { rows: readonly Order[]; complete: boolean };
/** What a reload reads with: the services, bound to the reload's signal (App: `service.*`). */
export type WorkspaceSource<C> = { catalog(light?: boolean): Promise<C>; orders(): Promise<Order[]>; orderPage(): Promise<OrderPage> };
/** How a part that was read lands on screen (App's `load`): it is shown and becomes the confirmed part. */
export type WorkspaceLand<C> = { catalog(fetch: () => Promise<C>): Promise<C>; orders(fetch: () => Promise<Order[]>): Promise<Order[]> };

/** One reload's reads (App.loadWorkspace, after the session check and the profile). `confirmed` gives the parts the
 *  server last answered for this account: a light sync keeps that catalogue (it is not landed again), and merges the first page of orders into those orders. `request.order` (an order notification): when
 *  the first page does not hold that order, the full history is read at once, so it never shows its old status until the
 *  next full read. Returns the settled parts, what was actually read, and how the cursors move. */
export async function readWorkspace<C>(request: WorkspaceReloadOptions | undefined,
  state: { cursors: SyncCursors; shown: OnScreen; confirmed: () => { catalog?: C; orders?: readonly Order[] } },
  source: WorkspaceSource<C>, land: WorkspaceLand<C>, now: number) {
  const start = state.confirmed();
  const known = start.catalog !== undefined && start.orders !== undefined ? { catalog: start.catalog } : null;
  const plan = planWorkspaceRead(request, { cursors: state.cursors, shown: state.shown, hasSnapshot: !!known }, now);
  const light = plan.catalogue === "sync" && !!known;
  let orders = plan.orders;
  const ordersNow = () => state.confirmed().orders ?? [];
  const full = () => source.orders().then((rows) => shareOrders(ordersNow(), rows));
  const [catalog, orderList] = await Promise.allSettled([
    land.catalog(() => source.catalog(light)),
    land.orders(orders === "full" ? full : () => source.orderPage().then((page) => {
      if (pageCovers(page, request?.order)) return mergeOrderPage(ordersNow(), page);
      orders = "full";
      return full();
    })),
  ]);
  const read: ReadPlan = { catalogue: light ? "sync" : "read", orders };
  const arrived = { catalogue: catalog.status === "fulfilled", orders: orderList.status === "fulfilled" };
  return { catalog, orders: orderList, read, cursors: (latest: SyncCursors) => afterWorkspaceRead(latest, read, arrived, now) };
}

// ---- The copy on the phone ----

/** A tiny record beside the copy on the phone (`workspace.<owner>`): when the server last confirmed that copy unchanged.
 *  An unchanged sync no longer rewrites the copy, so its own time can be much older than the last sync; offline,
 *  «طلباتي» shows the stamp's time instead. */
export const confirmedKey = (owner: string) => "workspace-confirmed." + owner;
type Stamp = { copy: number; at: number; cursor?: string };
/** The stamp for an unchanged sync at `now`: only for a copy written this launch (its write succeeded), named by its time.
 *  It also carries the catalogue cursor of that sync (catalogueSync/): nothing changed, so the copy is exactly what the
 *  server would build at that cursor, and the next launch asks only what changed since. */
export function confirmedStamp(saved: { at: number; written: boolean } | undefined, now: number, cursor?: string | null): Stamp | null {
  if (!saved?.written) return null;
  return typeof cursor === "string" ? { copy: saved.at, at: now, cursor } : { copy: saved.at, at: now };
}
/** The catalogue cursor for the copy read from the phone: its stamp's, when the stamp names this very copy, else the
 *  copy's own; null (a complete set at the next sync) for a copy of an earlier version. */
export function keptCursor(kept: { at: number; catalogue?: { cursor?: unknown } | null }, stamp: unknown): string | null {
  const s = stamp as Partial<Stamp> | null | undefined;
  if (s && typeof s === "object" && s.copy === kept.at && typeof s.cursor === "string") return s.cursor;
  const own = kept.catalogue?.cursor;
  return typeof own === "string" ? own : null;
}

/** The catalogue's next offer, campaign or collection boundary (the sync's `next_change_at`) syncs once more at that time
 *  plus a random 0–5 minutes, only while the app is in the foreground (catalogue-delta spec §10.3), so the phones that
 *  show it do not all ask in the same second. More than a day away: none (the safety cycle and the next events come
 *  first). Already past: within the spread. */
export const NEXT_CHANGE_SPREAD = 300_000;
export function nextChangeDelay(at: string | null | undefined, now: number, random: () => number = Math.random): number | null {
  const when = typeof at === "string" ? Date.parse(at) : Number.NaN;
  if (!Number.isFinite(when) || when - now > 24 * 3_600_000) return null;
  return Math.max(0, when - now) + Math.floor(Math.min(0.99999, Math.max(0, random())) * NEXT_CHANGE_SPREAD);
}
/** The timer for next_change_at (App). Within a day: a light sync at nextChangeDelay. Farther: a timer that only looks
 *  again once the boundary is within a day, or after a day when it is farther (later syncs answer the same string, so
 *  nothing else would re-arm it).
 *  `now`: the server's time (the phone's plus the last answer's offset, App), so a phone clock ahead of the server's
 *  does not sync before the boundary. `fired`: the boundary the last timer synced for. A boundary fires once: the same
 *  one again (a wide event's wait answer keeps it, a sync that keeps failing, a server that still answers it) arms no
 *  timer, so it never turns into a periodic sync; the next event or the 15-minute safety check asks instead (owner, 19
 *  December 2026). App does not count a fire that only joined a load already in flight (it asks once that load ends). */
export function nextChangeTimer(at: string | null | undefined, now: number, fired: string | null, random: () => number = Math.random): { delay: number; sync: boolean } | null {
  const when = typeof at === "string" ? Date.parse(at) : Number.NaN;
  if (!Number.isFinite(when) || fired === at) return null;
  const day = 24 * 3_600_000;
  // At most a day: a boundary weeks away would pass setTimeout's 2^31−1 ms, which a browser fires at once (a hot loop).
  if (when - now > day) return { delay: Math.min(day, when - now - day), sync: false };
  return { delay: nextChangeDelay(at, now, random) ?? 0, sync: true };
}
/** After a boundary's fire and its sync: the boundary counts as fired (nextChangeTimer then arms nothing more for it) once
 *  the server's clock (`serverNow`: the phone's plus the offset that sync set) has reached it; a fire that reached the
 *  server early (the phone's clock changed after the last answer set the offset) is not counted, so the timer is armed
 *  again on the corrected clock. A time that cannot be read is never armed again. */
export function boundaryFired(at: string | null | undefined, serverNow: number): string | null {
  if (typeof at !== "string") return null;
  const when = Date.parse(at);
  return Number.isFinite(when) && serverNow < when ? null : at;
}
/** The time to show for the copy read from the phone: its stamp's, when the stamp names this very copy and is newer. */
export function keptAt(kept: { at: number }, stamp: unknown): number {
  const s = stamp as Partial<Stamp> | null | undefined;
  return s && typeof s === "object" && s.copy === kept.at && typeof s.at === "number" && Number.isFinite(s.at) && s.at > kept.at ? s.at : kept.at;
}

// ---- Orders ----

/** The first page answers for `order`: it is her whole list, no order is named, or the page holds it. */
export const pageCovers = (page: OrderPage, order: string | undefined) => page.complete || !order || page.rows.some((row) => row.id === order);

/** An order's creation time in microseconds since the epoch, exact to the server's microseconds (Date.parse stops at ms),
 *  so the merge follows the server's (created_at desc, id desc) order even within one millisecond. */
export function orderInstant(value: string) {
  const fraction = /\.(\d+)/.exec(value);
  const whole = Date.parse(fraction ? value.replace(fraction[0], "") : value);
  if (!Number.isFinite(whole)) return Number.NaN;
  const micro = fraction ? Number((fraction[1] + "000000").slice(0, 6)) : 0;
  return whole * 1000 + micro;
}
const newer = (a: Order, b: Order) => {
  const ta = orderInstant(a.created_at), tb = orderInstant(b.created_at);
  return ta !== tb ? ta > tb : a.id > b.id;
};

const fingerprints = new WeakMap<Order, string>();
const fingerprint = (order: Order) => {
  let value = fingerprints.get(order);
  if (value === undefined) { value = JSON.stringify(order); fingerprints.set(order, value); }
  return value;
};

/** `next` with every row that did not change replaced by the object already shown; the very array shown when nothing
 *  changed at all (same rows, same order). */
export function shareOrders(previous: readonly Order[], next: readonly Order[]): Order[] {
  const byId = new Map(previous.map((order) => [order.id, order]));
  let same = previous.length === next.length;
  const shared = next.map((row, index) => {
    const old = byId.get(row.id);
    const kept = old && fingerprint(old) === fingerprint(row) ? old : row;
    if (kept !== previous[index]) same = false;
    return kept;
  });
  return same ? (previous as Order[]) : shared;
}

/** The first page of her orders (newest first), merged into what she has by id. A complete page is her whole list. An
 *  incomplete one replaces every order down to its oldest row (an order in that range the page does not have was deleted
 *  or hidden) and keeps the older pages she already has until the next full read. */
export function mergeOrderPage(previous: readonly Order[], page: { rows: readonly Order[]; complete: boolean }): Order[] {
  if (page.complete) return shareOrders(previous, page.rows);
  const oldest = page.rows[page.rows.length - 1];
  if (!oldest) return previous as Order[];
  const fresh = new Set(page.rows.map((order) => order.id));
  const older = previous.filter((order) => !fresh.has(order.id) && newer(oldest, order));
  return shareOrders(previous, [...page.rows, ...older]);
}

// ---- Returning to the app ----

export function resumeSyncDue({ leftAt, now, lastSyncAt }: { leftAt: number | undefined; now: number; lastSyncAt: number | undefined }) {
  if (leftAt === undefined) return false;
  return due(leftAt, RESUME_MIN_AWAY, now) || due(lastSyncAt, SYNC_INTERVAL.base, now);
}

/** When she left (the first non-active state) and whether coming back should sync. */
export function createResumeGate(clock: () => number = Date.now) {
  let leftAt: number | undefined;
  return {
    left() { leftAt ??= clock(); },
    back(lastSyncAt: number | undefined) {
      const answer = resumeSyncDue({ leftAt, now: clock(), lastSyncAt });
      leftAt = undefined;
      return answer;
    },
  };
}

// ---- Lanes ----

export type Lane = "orders" | "notices" | "wallet" | "club";
/** When each part of the screen was last asked to re-read. Each consumer depends on its own lane only. */
export type Lanes = { ordersAt: number; noticesAt: number; walletAt: number; clubAt: number };
export const initialLanes = (now: number): Lanes => ({ ordersAt: now, noticesAt: now, walletAt: now, clubAt: now });
const laneKey = { orders: "ordersAt", notices: "noticesAt", wallet: "walletAt", club: "clubAt" } as const;

/** Every sync, light (an event or the safety cycle) or full (pull to refresh, «إعادة المحاولة», a change she made),
 *  re-reads every lane: the side panels (wallet, templates, ads, home cards, the orders' side reads, Plus) have no timers of
 *  their own (owner, 19 December 2026). They also read when their screen opens. `kind: "lanes"` moves only `lanes` (a
 *  notification about the wallet or Plus). */
export function lanesAfterSync(lanes: Lanes, sync: { kind: "full" | "light" | "lanes"; lanes?: readonly Lane[] }, now: number): Lanes {
  if (sync.kind !== "lanes") return { ordersAt: now, noticesAt: now, walletAt: now, clubAt: now };
  const next = { ...lanes };
  for (const lane of sync.lanes ?? []) next[laneKey[lane]] = now;
  return next;
}

/** Which lanes a sync moves. A notification's sync (`only`) moves her orders, the notices and its own lanes: an order
 *  notification no longer re-reads the wallet, Plus, templates, ads and the home cards (about 14 calls). Every other sync
 *  (an event, the safety cycle, a change she made, pull to refresh) moves every lane. */
export function syncLaneMove(request: { light: boolean; lanes?: readonly Lane[]; only?: boolean }): { kind: "full" | "light" | "lanes"; lanes?: readonly Lane[] } {
  if (request.only) return { kind: "lanes", lanes: ["orders", "notices", ...(request.lanes ?? []).filter((lane) => lane !== "orders" && lane !== "notices")] };
  return { kind: request.light ? "light" : "full", lanes: request.lanes };
}

/** The connection came back (the offline check, a pull to refresh or the return to the app succeeded): every lane last
 *  asked to re-read while the screen was still offline (at or before `offlineUntil`) is asked again, since its read may
 *  have failed; a lane the reconnecting sync already moved is not read twice. The same object when nothing moves. */
export function lanesOnReconnect(lanes: Lanes, offlineUntil: number, now: number): Lanes {
  let next: Lanes | undefined;
  for (const key of Object.values(laneKey)) if (lanes[key] <= offlineUntil) (next ??= { ...lanes })[key] = now;
  return next ?? lanes;
}

/** Her orders changed (a new order, a status, a return): the orders' side reads follow at once. */
export const ordersLaneChanged = (lanes: Lanes, now: number): Lanes => ({ ...lanes, ordersAt: now });

/** A tapped or arriving notification syncs only its lane: an order (or an arrival of unknown kind) syncs her orders
 *  lightly, and that order itself even when it is older than the first page; the rest re-read the notices and their own
 *  lane. Never the catalogue. */
export function notificationSync(target: NotificationDestination | undefined): { workspace: boolean; lanes: Lane[]; order?: string } {
  switch (target?.kind) {
    case undefined: return { workspace: true, lanes: ["notices"] };
    // The order is named: a light sync reads the full history when the first page does not hold it (readWorkspace).
    case "order": return { workspace: true, lanes: ["notices"], order: target.id };
    case "pickup":
    case "invest": return { workspace: false, lanes: ["notices", "wallet"] };
    case "club":
    case "company-goal": return { workspace: false, lanes: ["notices", "club"] };
    default: return { workspace: false, lanes: ["notices"] };
  }
}

// ---- Availability labels ----

export type Labels = { checked_at?: string; products: unknown; multi_provinces: unknown };
/** A fresh read of the availability labels (390 KB for 5,200 SKUs). When only `checked_at` moved, the labels keep their
 *  products object (the grid does not recompute) and take the new time, and the copy on the phone is rewritten only
 *  once per LABELS_COPY_EVERY (an offline launch then shows an age at most that much older, never a younger one).
 *  `savedAt` is when the copy on the phone was last written. */
export function settleLabels<T extends Labels>(previous: T | null | undefined, next: T, savedAt: number, now: number): { labels: T; write: boolean } {
  const unchanged = !!previous && JSON.stringify(previous.products) === JSON.stringify(next.products)
    && JSON.stringify(previous.multi_provinces) === JSON.stringify(next.multi_provinces);
  if (!unchanged) return { labels: next, write: true };
  return { labels: { ...previous, checked_at: next.checked_at }, write: now - savedAt >= LABELS_COPY_EVERY };
}

/** Whether the shared availability labels should be read again now. They have no timer of their own: they are read with
 *  every new catalogue, and again when a sync landed or their screen opened (`since`) after they were read, once their
 *  lifetime (120 s) has passed and a screen that shows them is visible. A failed read has its own retry (useLabelRetry). */
export function labelsDue(status: { at: number; loading: boolean; failures: number }, now: number, visible: boolean, since: number) {
  if (!visible || status.loading || status.failures || !status.at) return false;
  return since > status.at && now - status.at >= labelLifetime;
}

// ---- Installation report ----

export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);
export const installationKey = (report: { rpc: string; params: Record<string, unknown> }) => report.rpc + ":" + JSON.stringify(report.params);
export const installationDue = (installed: SyncCursors["installed"], key: string, day: string) => !installed || installed.key !== key || installed.day !== day;

// ---- The cursors per account ----

type Storage = { get<T>(key: string): Promise<T | null>; set(key: string, value: unknown): Promise<void>; remove(key: string): Promise<void> };
export const syncKey = (owner: string) => "sync." + owner;

export function createSyncCursors(storage: Storage) {
  const memory = new Map<string, SyncCursors>();
  const loading = new Map<string, Promise<SyncCursors>>();
  return {
    current: (owner: string): SyncCursors => memory.get(owner) ?? {},
    /** The saved part (the installation report's day), read once per account and launch. */
    load(owner: string): Promise<SyncCursors> {
      let read = loading.get(owner);
      if (!read) {
        read = storage.get<{ installed?: SyncCursors["installed"] }>(syncKey(owner)).catch(() => null).then((saved) => {
          const installed = saved?.installed && typeof saved.installed.key === "string" && typeof saved.installed.day === "string" ? saved.installed : undefined;
          const now = memory.get(owner) ?? {};
          const merged = installed && !now.installed ? { ...now, installed } : now;
          memory.set(owner, merged);
          return merged;
        });
        loading.set(owner, read);
      }
      // The vault is read once; later calls answer with what this launch has learned since (a report just made).
      return read.then(() => memory.get(owner) ?? {});
    },
    update(owner: string, patch: Partial<Omit<SyncCursors, "installed">>) {
      memory.set(owner, { ...memory.get(owner), ...patch });
    },
    async markInstalled(owner: string, installed: NonNullable<SyncCursors["installed"]>) {
      memory.set(owner, { ...memory.get(owner), installed });
      await storage.set(syncKey(owner), { installed });
    },
    async forget(owner: string) {
      memory.delete(owner);
      loading.delete(owner);
      await storage.remove(syncKey(owner));
    },
  };
}

/** The copy kept on the phone, as App reads it (its `cursor` is keptCursor's). */
type KeptCopy = {
  supervisorSale?: boolean; cursor?: string | null; snapshot?: { catalog?: Catalog };
  catalogue?: { labels?: LabelState | null; nextChangeAt?: string | null } | null;
};
/** The state a catalogue sync starts from (App syncCatalog): the last sync's; else the catalogue on screen with no
 *  cursor; else the copy kept on the phone, shown or not (an unverified session, the supervisor on the shared web, a copy
 *  read after the server answered), with its cursor, so a relaunch is a delta and not the complete set (the server's
 *  viewer check answers a complete set to anyone else); else nothing (a complete set). A copy of the other storefront
 *  (the supervisor's shop against her marketer catalogue) is not used. */
export function catalogueStart(from: { held: CatalogueState | null; onScreen: Catalog | undefined; kept: KeptCopy | null; supervisorSale: boolean }): CatalogueState {
  const { held, onScreen, kept } = from;
  if (held && (!onScreen || held.catalog === onScreen)) return held;
  if (onScreen) return stateFromCatalog(onScreen, null, null);
  const catalog = kept?.snapshot?.catalog;
  if (kept && catalog && Array.isArray(catalog.products) && !!kept.supervisorSale === from.supervisorSale) {
    const meta = kept.catalogue ?? null;
    return stateFromCatalog(catalog, typeof kept.cursor === "string" ? kept.cursor : null, meta?.labels ?? null, meta?.nextChangeAt ?? null);
  }
  return emptyState();
}
