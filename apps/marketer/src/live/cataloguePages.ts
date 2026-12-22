// Only replaceable snapshots use this store. The authenticated vault for order
// drafts, outbox, sessions and payments remains independent of cache eviction.
import type { Catalog, Order } from "./model.ts";
import { fnv1a32 } from "./catalogueSync/sha256.ts";

export const pageSize = 80;
export function isSnapshot(key: string) {
  return key.startsWith("workspace.") || key === "availability.catalogue";
}

export function visibleRows<T>(items: T[], columns: number, limit: number) {
  const result: T[][] = [];
  for (let i = 0; i < Math.min(limit, items.length); i += columns) result.push(items.slice(i, i + columns));
  return result;
}

// FlashList can still read data[oldIndex] while a deferred search or an
// availability update shrinks the list. Retire that holder without painting
// a previous product, remounting the list or losing focus in the search box.
export function productRowKey(row: { id: string }[] | undefined, index: number) {
  return row?.[0]?.id ?? `missing-row:${index}`;
}

export function renderProductRow<T, R>(row: T[] | undefined, draw: (items: T[]) => R) {
  return row?.length ? draw(row) : null;
}

type Workspace = { snapshot: { catalog: Catalog; orders: Order[] } };
type Labels = { products: Record<string, unknown> };
type Manifest = { version: 1; counts: number[]; base: Workspace | Labels };
type Reader = (part: string) => Promise<unknown>;
type Writer = (part: string, value: unknown) => Promise<void>;

// Avoid one giant JS string, base64 buffer or Android SQLite row. Each awaited
// page gives the UI a turn. Publish the manifest only after the last page.
export async function writePages(key: string, value: unknown, write: Writer) {
  const groups: unknown[][] = [];
  let base: Workspace | Labels;
  if (key === "availability.catalogue") {
    const labels = value as Labels;
    groups.push(Object.entries(labels.products));
    base = { ...labels, products: {} };
  } else {
    const workspace = value as Workspace;
    const { snapshot } = workspace;
    groups.push(snapshot.catalog.products, snapshot.orders);
    base = { ...workspace, snapshot: { ...snapshot, catalog: { ...snapshot.catalog, products: [] }, orders: [] } };
  }
  for (const [index, records] of groups.entries()) {
    for (let offset = 0; offset < records.length; offset += pageSize) {
      await write(index + "-" + offset, records.slice(offset, offset + pageSize));
    }
  }
  await write("index", { version: 1, counts: groups.map((group) => group.length), base });
}

export async function readPages(key: string, read: Reader) {
  const { version, counts, base } = await read("index") as Manifest;
  const labels = key === "availability.catalogue";
  if (version !== 1 || !Array.isArray(counts) || counts.length !== (labels ? 1 : 2)) throw Error("snapshot_index");
  const groups: unknown[][] = [];
  for (const [index, count] of counts.entries()) {
    if (!Number.isSafeInteger(count) || count < 0 || count > 100_000) throw Error("snapshot_count");
    const rows: unknown[] = [];
    for (let offset = 0; offset < count; offset += pageSize) {
      const part = await read(index + "-" + offset);
      if (!Array.isArray(part) || part.length !== Math.min(pageSize, count - offset)) throw Error("snapshot_page");
      rows.push(...part);
    }
    groups.push(rows);
  }
  if (labels) return { ...base, products: Object.fromEntries(groups[0] as [string, unknown][]) };
  const { snapshot } = base as Workspace;
  return { ...base, snapshot: { ...snapshot, catalog: { ...snapshot.catalog, products: groups[0] }, orders: groups[1] } };
}

// ---- v2: pages that are written once, plus a manifest (catalogue-delta spec §10.2) ----
//
// The catalogue sync changes a few products at a time, so the copy on the phone must not be rewritten whole. Cards are
// bucketed by group key (CARD_BUCKETS pages), the availability labels by product (LABEL_BUCKETS), the card order and
// her orders by offset. A page holding the very objects it held when it was last written (the sync keeps unchanged
// products as the same objects) keeps its file: a sync that changes one product writes one card page plus the manifest.
// The manifest is written last and names every page of the copy, so a crash leaves the previous copy readable; pages no
// manifest names are swept after it. Page names are unique per write, never reused (the files are sealed with the
// name). Deviation from §10.2: pages are named by identity, not by a sha256 of their JSON, which would serialise the
// whole catalogue on every save; a restored copy seeds the same memory, so a relaunch does not rewrite it either.
export const CARD_BUCKETS = 64;
export const LABEL_BUCKETS = 16;
export const ORDER_KEYS_PER_PAGE = 500;
/** Pages read at once (`read`). One after another, 64 card buckets waited behind the opening shell's own work (2.5 s on
 *  the web for a handful of products), so the server's answer for her profile always came first and the copy was never shown. */
export const READS_AT_ONCE = 8;
/** The manifest's name for a page with nothing in it: neither written nor read (a small catalogue fills few buckets). */
const EMPTY = "";

type GroupId = "c" | "o" | "r" | "l";
type ManifestV2 = {
  version: 2;
  base: unknown;
  pages: Record<GroupId, string[]>;
  counts: Record<GroupId, number>;
};
export type PageIo = {
  readManifest(): Promise<unknown | null>;
  readPage(name: string): Promise<unknown>;
  writePage(name: string, data: unknown): Promise<void>;
  /** Publishes the new copy (atomically where the store allows it). */
  writeManifest(manifest: unknown): Promise<void>;
  /** Removes every page not in `keep` (after the manifest). */
  sweep(keep: Set<string>): Promise<void>;
  /** The v1 copy's parts (`index`, `0-0`…), when this store has one. */
  readV1?(part: string): Promise<unknown>;
  /** The page names of the manifest committed now (null: none), for a store another writer shares (the web's tabs share
   *  IndexedDB): a remembered page is reused only while that manifest still names it, as the other tab may have swept
   *  it. Absent: this launch is the only writer (the phone). */
  committed?(): Promise<Set<string> | null>;
};
type WorkspaceV2 = {
  snapshot: { catalog: Catalog; orders: Order[] };
  catalogue?: { labels?: { products?: Record<string, unknown> } | null } | null;
};
type Page = { refs: readonly unknown[]; data: unknown[] };
type Remembered = { refs: readonly unknown[]; name: string };

const groupKey = (card: { id: string; family?: { id: string } | null }) => (card.family ? "f:" + card.family.id : "s:" + card.id);
const sameRefs = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const chunks = <T>(list: readonly T[], size: number) => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

function pagesOf(value: WorkspaceV2): { groups: Record<GroupId, Page[]>; counts: Record<GroupId, number>; base: unknown } {
  const { catalog, orders } = value.snapshot;
  const buckets: { key: string; card: unknown }[][] = Array.from({ length: CARD_BUCKETS }, () => []);
  const order: string[] = [];
  for (const card of catalog.products) {
    const key = groupKey(card);
    order.push(key);
    buckets[fnv1a32(key) % CARD_BUCKETS].push({ key, card });
  }
  const cards = buckets.map((items) => {
    items.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const data = items.map((x) => x.card);
    return { refs: data, data };
  });
  const keys = chunks(order, ORDER_KEYS_PER_PAGE).map((data) => ({ refs: data, data }));
  const rows = chunks(orders, pageSize).map((data) => ({ refs: data, data }));
  const labelMap = value.catalogue?.labels?.products ?? null;
  const labelBuckets: [string, unknown][][] = labelMap ? Array.from({ length: LABEL_BUCKETS }, () => []) : [];
  if (labelMap) for (const entry of Object.entries(labelMap)) labelBuckets[fnv1a32(entry[0]) % LABEL_BUCKETS].push(entry);
  const labels = labelBuckets.map((entries) => {
    entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return { refs: entries.flat(), data: entries };
  });
  const base = {
    ...value,
    snapshot: { ...value.snapshot, catalog: { ...catalog, products: [] }, orders: [] },
    ...(value.catalogue ? { catalogue: { ...value.catalogue, ...(value.catalogue.labels ? { labels: { ...value.catalogue.labels, products: {} } } : {}) } } : {}),
  };
  return {
    groups: { c: cards, o: keys, r: rows, l: labels },
    counts: { c: catalog.products.length, o: order.length, r: orders.length, l: labelMap ? Object.keys(labelMap).length : -1 },
    base,
  };
}

let names = 0;
const pageName = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) + "-" + (names++).toString(36);

/** The v2 copy of the workspaces, with the memory of what each page last held (per key, per launch). */
export function createSnapshotPages() {
  const memory = new Map<string, Record<GroupId, Remembered[]>>();
  /** Bumped by forget: a write that was under way then (sign-out on the phone erases its files) is not remembered. */
  const forgotten = new Map<string, number>();
  return {
    async write(key: string, value: unknown, io: PageIo, current: () => boolean = () => true) {
      const { groups, counts, base } = pagesOf(value as WorkspaceV2);
      const known = memory.get(key);
      const epoch = forgotten.get(key) ?? 0;
      const live = known && io.committed ? await io.committed() : undefined;
      const next = {} as Record<GroupId, Remembered[]>;
      const manifest: ManifestV2 = { version: 2, base, pages: { c: [], o: [], r: [], l: [] }, counts };
      for (const group of ["c", "o", "r", "l"] as GroupId[]) {
        next[group] = [];
        for (const [index, page] of groups[group].entries()) {
          const before = known?.[group]?.[index];
          let name: string;
          if (!page.data.length) name = EMPTY;
          else if (before && before.name !== EMPTY && sameRefs(before.refs, page.refs) && (live === undefined || !!live?.has(before.name))) name = before.name;
          else {
            if (!current()) throw Error("superseded");
            name = pageName();
            await io.writePage(name, page.data);
          }
          next[group].push({ refs: page.refs, name });
          manifest.pages[group].push(name);
        }
      }
      if (!current()) throw Error("superseded");
      await io.writeManifest(manifest);
      if ((forgotten.get(key) ?? 0) === epoch) memory.set(key, next);
      await io.sweep(new Set(Object.values(manifest.pages).flat())).catch(() => {});
    },
    async read(key: string, io: PageIo): Promise<unknown | null> {
      const manifest = await io.readManifest() as ManifestV2 | null;
      if (!manifest) {
        // The v1 copy of an earlier version: read once (no cursor, so the next sync downloads a complete set while it
        // is shown); the first v2 write erases it.
        const readV1 = io.readV1;
        if (!readV1) return null;
        const index = await readV1("index").catch(() => null);
        if (!index) return null;
        return readPages(key, (part) => (part === "index" ? Promise.resolve(index) : readV1(part)));
      }
      if (manifest.version !== 2 || !manifest.pages || !manifest.counts) throw Error("snapshot_index");
      const remembered = {} as Record<GroupId, Remembered[]>;
      const wanted = (["c", "o", "r", "l"] as GroupId[]).flatMap((group) => (manifest.pages[group] ?? []).map((name, index) => ({ group, name, index })));
      const found: Record<GroupId, unknown[][]> = { c: [], o: [], r: [], l: [] };
      let next = 0;
      const reader = async () => {
        while (next < wanted.length) {
          const { group, name, index } = wanted[next++];
          try {
            const data = name === EMPTY ? [] : await io.readPage(name);
            if (!Array.isArray(data)) throw Error("snapshot_page");
            found[group][index] = data;
          } catch (problem) {
            // One page lost refuses the copy: the other readers stop too.
            next = wanted.length;
            throw problem;
          }
        }
      };
      await Promise.all(Array.from({ length: READS_AT_ONCE }, reader));
      for (const group of ["c", "o", "r", "l"] as GroupId[]) {
        remembered[group] = (manifest.pages[group] ?? []).map((name, index) => {
          const data = found[group][index];
          return { refs: group === "l" ? (data as unknown[][]).flat() : data, name };
        });
      }
      const { c: cardPages, o: orderPages, r: rowPages, l: labelPages } = found;
      const byKey = new Map<string, unknown>();
      for (const page of cardPages) for (const card of page) byKey.set(groupKey(card as { id: string }), card);
      const order = orderPages.flat() as string[];
      const products = order.map((k) => byKey.get(k));
      if (products.length !== manifest.counts.c || products.some((p) => p === undefined)) throw Error("snapshot_page");
      const orders = rowPages.flat();
      if (orders.length !== manifest.counts.r) throw Error("snapshot_count");
      const base = manifest.base as WorkspaceV2 & Record<string, unknown>;
      let catalogue = base.catalogue;
      if (manifest.counts.l >= 0 && catalogue?.labels) {
        const entries = labelPages.flat() as [string, unknown][];
        if (entries.length !== manifest.counts.l) throw Error("snapshot_count");
        catalogue = { ...catalogue, labels: { ...catalogue.labels, products: Object.fromEntries(entries) } };
      }
      // A relaunch: what the pages hold now is what she will see, so an unchanged page is not written again. A key
      // already written this launch keeps its own memory (the objects on screen are those).
      if (!memory.has(key)) memory.set(key, remembered);
      return { ...base, snapshot: { ...base.snapshot, catalog: { ...base.snapshot.catalog, products }, orders }, ...(catalogue ? { catalogue } : {}) };
    },
    forget(key: string) { memory.delete(key); forgotten.set(key, (forgotten.get(key) ?? 0) + 1); },
  };
}

// ---- The web's records (vault.web.ts) ----
//
// On the web every page is its own sealed record in IndexedDB (`snap:<key>:page:<name>`) beside the manifest
// (`snap:<key>:manifest`), and every tab of the account shares them. Nothing is cached per tab: `committed` and the
// sweep read the manifest that is committed now. `exclusive`: the caller holds the tabs' lock for this key
// (withTabLock), so a page record no manifest names belongs to no write in progress (an interrupted write, a closed tab)
// and is swept; without the lock only the pages of the manifest it replaced are.
export type RecordStore = {
  get(name: string): Promise<unknown>;
  set(name: string, value: unknown): Promise<void>;
  remove(name: string): Promise<void>;
  /** The record names that start with `prefix` (absent: the sweep keeps to the replaced manifest's pages). */
  names?(prefix: string): Promise<string[]>;
};
const manifestRecord = (key: string) => "snap:" + key + ":manifest";
const pagePrefix = (key: string) => "snap:" + key + ":page:";
const namesOf = (manifest: unknown) =>
  new Set(Object.values((manifest as { pages?: Record<string, string[]> } | null)?.pages ?? {}).flat().filter((name) => name !== EMPTY));
export function recordPageIo(key: string, store: RecordStore, current: () => boolean = () => true, exclusive = false) {
  let replaced = new Set<string>();
  const unnamed = async (keep: Set<string>) => {
    const all = new Set(replaced);
    if (exclusive && store.names) for (const name of await store.names(pagePrefix(key))) all.add(name.slice(pagePrefix(key).length));
    return [...all].filter((name) => !keep.has(name));
  };
  return {
    readManifest: () => store.get(manifestRecord(key)),
    async readPage(name: string) {
      const page = await store.get(pagePrefix(key) + name);
      if (page === null || page === undefined) throw Error("snapshot_page");
      return page;
    },
    async writePage(name: string, data: unknown) {
      if (!current()) throw Error("superseded");
      await store.set(pagePrefix(key) + name, data);
    },
    async writeManifest(manifest: unknown) {
      if (!current()) throw Error("superseded");
      replaced = namesOf(await store.get(manifestRecord(key)).catch(() => null));
      await store.set(manifestRecord(key), manifest);
      // The single record of an earlier version goes with the first paged copy.
      await store.remove(key).catch(() => {});
    },
    async sweep(keep: Set<string>) {
      for (const name of await unnamed(keep)) await store.remove(pagePrefix(key) + name).catch(() => {});
    },
    async committed() {
      const manifest = await store.get(manifestRecord(key));
      return manifest ? namesOf(manifest) : null;
    },
    /** Removes the copy: every page its manifest names (and, under the lock, every other page record), then the rest. */
    async removeAll() {
      replaced = namesOf(await store.get(manifestRecord(key)).catch(() => null));
      for (const name of await unnamed(new Set())) await store.remove(pagePrefix(key) + name).catch(() => {});
      await store.remove(manifestRecord(key));
      await store.remove(key);
    },
  } satisfies PageIo & { removeAll(): Promise<void> };
}

/** The part of the Web Locks API the copy uses (navigator.locks: Chrome 69, Safari 15.4, Firefox 96). */
export type TabLocks = { request<T>(name: string, job: () => Promise<T>): Promise<T> };
/** Runs a job on the copy of `key` under one exclusive lock shared by every tab of the origin, so two tabs never write,
 *  sweep or read the same copy at once (`exclusive` true). A browser without Web Locks runs it as before; `committed`
 *  still keeps a tab from naming a page another tab swept. */
export function withTabLock<T>(locks: TabLocks | undefined, key: string, job: (exclusive: boolean) => Promise<T>): Promise<T> {
  if (!locks || typeof locks.request !== "function") return job(false);
  return locks.request("naturecare-snapshot:" + key, () => job(true));
}

// Per account, serialize snapshot replacement, read and removal. A newer write
// or logout cancels superseded writes at a page boundary. Reads see complete data only.
export function snapshotQueue() {
  const tails = new Map<string, Promise<unknown>>();
  const latest = new Map<string, object>();
  return function schedule<T>(key: string, replace: boolean, job: (current: () => boolean) => Promise<T>) {
    const version = {};
    if (replace) latest.set(key, version);
    const task = (tails.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => job(() => latest.get(key) === version));
    tails.set(key, task);
    return task.finally(() => {
      if (tails.get(key) === task) tails.delete(key);
      if (latest.get(key) === version) latest.delete(key);
    });
  };
}
