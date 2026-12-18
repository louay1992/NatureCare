// Only replaceable snapshots use this store. The authenticated vault for order
// drafts, outbox, sessions and payments remains independent of cache eviction.
import type { Catalog, Order } from "./model.ts";

export const pageSize = 80;
export function isSnapshot(key: string) {
  return key.startsWith("workspace.") || key === "availability.catalogue";
}

export function visibleRows<T>(items: T[], columns: number, limit: number) {
  const result: T[][] = [];
  for (let i = 0; i < Math.min(limit, items.length); i += columns) result.push(items.slice(i, i + columns));
  return result;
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
