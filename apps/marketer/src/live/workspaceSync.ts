// How the marketer workspace stays fresh without reloading all of it (performance plan, PR 2).
//
// Before: every 30 s on «الرئيسية» and «طلباتي», on every return to the app and on every notification, App reloaded the
// whole workspace (the 8.5 MB catalogue, every page of her orders, 17 calls) and Shell's single `updatedAt` re-read every
// side panel with it; each load was written to the phone again. Measured on 5,200 products and 650 orders: 54 calls and
// 28.55 MB per 100 s idle, 9.51 MB per return to the app.
//
// Now a background sync is light: her session, her profile (both keep revocation detection) and the first page of her
// orders merged by id. The catalogue is read on first entry, on pull to refresh and «إعادة المحاولة», at an offer
// boundary and when it is older than CATALOGUE_MAX_AGE; the full order history every ORDERS_FULL_EVERY. Each part of the
// screen follows its own lane. Prices stay authoritative at quote and submit (p_revision, the outbox), so a catalogue up
// to CATALOGUE_MAX_AGE old only shows older browsing data.
//
// Everything here is pure (or takes its storage), so the tests drive it directly; App.tsx and Shell.tsx carry it out.
import type { Order } from "./model";
import type { WorkspaceReloadOptions } from "./workspaceLoad";
import type { NotificationDestination } from "./storefront/notificationDestination";
import { labelLifetime } from "./storefront/availabilityRefresh.ts";

/** The background sync: 60 s ±20% per cycle, backing off 60 → 120 → 240 → 480 → 600 s on failure. */
export const SYNC_INTERVAL = { base: 60_000, max: 600_000, jitter: 0.2, onlineDelay: 5_000 };
/** Offline (the copy on the phone is shown): the connection is checked from 15 s, backing off to 2 minutes; the browser's
 *  `online` event and a return to the app check at once (within 0–5 s). */
export const OFFLINE_PROBE = { base: 15_000, max: 120_000, jitter: 0.2, onlineDelay: 5_000 };
/** An order whose send reply was lost: its orders are read again from 12 s, backing off to 2 minutes, until it is confirmed. */
export const SEND_CONFIRMATION = { base: 12_000, max: 120_000, jitter: 0.2, onlineDelay: 5_000 };
/** How old the catalogue may get before a light sync reads it again. Owner decision (plan §3.1): 15 minutes until the
 *  catalogue version stamp (PR 5) lands, then 60 minutes. */
export const CATALOGUE_MAX_AGE = 15 * 60_000;
/** The full order history (every page) is read again this often; a light sync reads only the first page. */
export const ORDERS_FULL_EVERY = 10 * 60_000;
/** A return to the app syncs when she was away this long, or the last successful sync is this old. */
export const RESUME_MIN_AWAY = 60_000;
/** The wallet, templates, ads, home cards and the orders' side reads (shipping, holds, live tracking, edit requests,
 *  follow-ups) are read again this often when nothing else asked for them. */
export const SIDE_LANE_EVERY = 5 * 60_000;
/** NatureCare Plus (marketer_club_refresh, which also sweeps vouchers and expiries) at most this often from the overview;
 *  opening Plus reads it itself. */
export const CLUB_EVERY = 10 * 60_000;

const due = (at: number | undefined, every: number, now: number) => at === undefined || now < at || now - at >= every;

// ---- What a reload reads ----

/** In memory per account (catalogue and full-history times), plus the day of the last installation report, which is
 *  also kept on the phone in `sync.<owner>` so it runs once per app version per day across launches. */
export type SyncCursors = { catalogueAt?: number; ordersAt?: number; installed?: { key: string; day: string } };
export type ReadPlan = { catalogue: "read" | "keep"; orders: "full" | "page" };
type OnScreen = { catalog: boolean; orders: boolean; kept?: number };

/** A light sync of a workspace already on screen (and confirmed by the server, not the copy kept on the phone) keeps the
 *  catalogue while it is younger than its max age, and reads only the first page of orders between full reads. Every other
 *  reload (first entry, pull to refresh, «إعادة المحاولة», a role change) reads everything, as before. */
export function planWorkspaceRead(request: WorkspaceReloadOptions | undefined,
  state: { cursors: SyncCursors; shown: OnScreen; hasSnapshot: boolean }, now: number): ReadPlan {
  const light = !!request?.light && state.hasSnapshot && state.shown.catalog && state.shown.orders && state.shown.kept === undefined;
  if (!light) return { catalogue: "read", orders: "full" };
  return {
    catalogue: request?.catalogue || due(state.cursors.catalogueAt, CATALOGUE_MAX_AGE, now) ? "read" : "keep",
    orders: due(state.cursors.ordersAt, ORDERS_FULL_EVERY, now) ? "full" : "page",
  };
}

/** The cursors after a read that started at `now`: a part moves only when it was read in full and arrived. */
export function afterWorkspaceRead(cursors: SyncCursors, plan: ReadPlan, arrived: { catalogue: boolean; orders: boolean }, now: number): SyncCursors {
  return {
    ...cursors,
    ...(plan.catalogue === "read" && arrived.catalogue ? { catalogueAt: now } : {}),
    ...(plan.orders === "full" && arrived.orders ? { ordersAt: now } : {}),
  };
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
export type WorkspaceSource<C> = { catalog(): Promise<C>; orders(): Promise<Order[]>; orderPage(): Promise<OrderPage> };
/** How a part that was read lands on screen (App's `load`): it is shown and becomes the confirmed part. */
export type WorkspaceLand<C> = { catalog(fetch: () => Promise<C>): Promise<C>; orders(fetch: () => Promise<Order[]>): Promise<Order[]> };

/** One reload's reads (App.loadWorkspace, after the session check and the profile). `confirmed` gives the parts the
 *  server last answered for this account: a light sync keeps that catalogue while it is younger than its max age (it is
 *  not landed again), and merges the first page of orders into those orders. `request.order` (an order notification): when
 *  the first page does not hold that order, the full history is read at once, so it never shows its old status until the
 *  next full read. Returns the settled parts, what was actually read, and how the cursors move. */
export async function readWorkspace<C>(request: WorkspaceReloadOptions | undefined,
  state: { cursors: SyncCursors; shown: OnScreen; confirmed: () => { catalog?: C; orders?: readonly Order[] } },
  source: WorkspaceSource<C>, land: WorkspaceLand<C>, now: number) {
  const start = state.confirmed();
  const known = start.catalog !== undefined && start.orders !== undefined ? { catalog: start.catalog } : null;
  const plan = planWorkspaceRead(request, { cursors: state.cursors, shown: state.shown, hasSnapshot: !!known }, now);
  const keep = plan.catalogue === "keep" && known;
  let orders = plan.orders;
  const ordersNow = () => state.confirmed().orders ?? [];
  const full = () => source.orders().then((rows) => shareOrders(ordersNow(), rows));
  const [catalog, orderList] = await Promise.allSettled([
    keep ? Promise.resolve(keep.catalog) : land.catalog(() => source.catalog()),
    land.orders(orders === "full" ? full : () => source.orderPage().then((page) => {
      if (pageCovers(page, request?.order)) return mergeOrderPage(ordersNow(), page);
      orders = "full";
      return full();
    })),
  ]);
  const read: ReadPlan = { catalogue: keep ? "keep" : "read", orders };
  const arrived = { catalogue: catalog.status === "fulfilled", orders: orderList.status === "fulfilled" };
  return { catalog, orders: orderList, read, cursors: (latest: SyncCursors) => afterWorkspaceRead(latest, read, arrived, now) };
}

// ---- The copy on the phone ----

/** A tiny record beside the copy on the phone (`workspace.<owner>`): when the server last confirmed that copy unchanged.
 *  An unchanged sync no longer rewrites the copy, so its own time can be up to CATALOGUE_MAX_AGE old; offline, «طلباتي»
 *  shows the stamp's time instead. */
export const confirmedKey = (owner: string) => "workspace-confirmed." + owner;
type Stamp = { copy: number; at: number };
/** The stamp for an unchanged sync at `now`: only for a copy written this launch (its write succeeded), named by its time. */
export function confirmedStamp(saved: { at: number; written: boolean } | undefined, now: number): Stamp | null {
  return saved?.written ? { copy: saved.at, at: now } : null;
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
  return due(leftAt, RESUME_MIN_AWAY, now) || due(lastSyncAt, RESUME_MIN_AWAY, now);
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

/** A full sync (pull to refresh, «إعادة المحاولة», a change she made) re-reads every lane, as `updatedAt` did. A light
 *  sync re-reads the notices, and the side lanes only when they are due; `lanes` names extra lanes to move now. */
export function lanesAfterSync(lanes: Lanes, sync: { kind: "full" | "light" | "lanes"; lanes?: readonly Lane[] }, now: number): Lanes {
  if (sync.kind === "full") return { ordersAt: now, noticesAt: now, walletAt: now, clubAt: now };
  const next = { ...lanes };
  if (sync.kind === "light") {
    next.noticesAt = now;
    if (due(lanes.ordersAt, SIDE_LANE_EVERY, now)) next.ordersAt = now;
    if (due(lanes.walletAt, SIDE_LANE_EVERY, now)) next.walletAt = now;
    if (due(lanes.clubAt, CLUB_EVERY, now)) next.clubAt = now;
  }
  for (const lane of sync.lanes ?? []) next[laneKey[lane]] = now;
  return next;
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
 *  once per CATALOGUE_MAX_AGE (an offline launch then shows an age at most that much older, never a younger one).
 *  `savedAt` is when the copy on the phone was last written. */
export function settleLabels<T extends Labels>(previous: T | null | undefined, next: T, savedAt: number, now: number): { labels: T; write: boolean } {
  const unchanged = !!previous && JSON.stringify(previous.products) === JSON.stringify(next.products)
    && JSON.stringify(previous.multi_provinces) === JSON.stringify(next.multi_provinces);
  if (!unchanged) return { labels: next, write: true };
  return { labels: { ...previous, checked_at: next.checked_at }, write: now - savedAt >= CATALOGUE_MAX_AGE };
}

/** ms until the shared availability labels should be read again, or null for no timer: they are re-read once their
 *  lifetime passed while a screen that shows them is visible. A failed read has its own retry (useLabelRetry), and the
 *  first read comes with the catalogue. */
export function labelsWait(status: { at: number; loading: boolean; failures: number }, now: number, visible: boolean) {
  if (!visible || status.loading || status.failures || !status.at) return null;
  return Math.max(0, status.at + labelLifetime - now);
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
