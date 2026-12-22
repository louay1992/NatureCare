import * as fs from "expo-file-system/legacy";
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from "expo-crypto";
import { createSnapshotPages, readPages, snapshotQueue, writePages, type PageIo } from "./cataloguePages";

type Seal = (name: string, value: unknown) => Promise<string>;
type Open = (name: string, raw: string) => Promise<unknown>;
const schedule = snapshotQueue();
const pagesV2 = createSnapshotPages();
const LIMIT = 32 * 1024 * 1024;
const GENERATION = /^\d{13}-[a-f0-9-]{36}$/i;
const MANIFEST = /^manifest-\d{13}-[a-f0-9-]{36}$/i;
/** The workspace copies use the v2 layout (cataloguePages.ts): `pages/<name>` written once, plus `manifest-<gen>`. The
 *  shared labels key keeps the v1 layout until the catalogue sync replaces it. */
const paged = (key: string) => key.startsWith("workspace.");
const erase = (path: string) => fs.deleteAsync(path, { idempotent: true });
async function root(key: string) {
  if (!fs.cacheDirectory) throw Error("no_cache");
  return fs.cacheDirectory + "nc-snapshots/" + await digestStringAsync(CryptoDigestAlgorithm.SHA256, key) + "/";
}

// Reconstructible, encrypted cache only. An interrupted write leaves the last
// committed directory readable. Each page is bound to the account AND generation.
export function persistSnapshot(key: string, value: unknown, seal: Seal) {
  if (paged(key)) return persistPaged(key, value, seal);
  return schedule(key, true, async (current) => {
    if (!current()) return;
    const folder = await root(key);
    const generation = Date.now().toString().padStart(13, "0") + "-" + randomUUID();
    const pending = folder + "pending";
    await erase(pending);
    await fs.makeDirectoryAsync(pending, { intermediates: true });
    let bytes = 0;
    try {
      await writePages(key, value, async (part, data) => {
        if (!current()) throw Error("superseded");
        const ciphertext = await seal(key + "/" + generation + "/" + part, data);
        bytes += ciphertext.length;
        if (bytes > 32 * 1024 * 1024) throw Error("snapshot_limit");
        await fs.writeAsStringAsync(pending + "/" + part, ciphertext);
      });
      if (!current()) return;
      await fs.moveAsync({ from: pending, to: folder + generation });
      for (const name of await fs.readDirectoryAsync(folder)) {
        if (name !== generation) await erase(folder + name);
      }
    } finally { await erase(pending).catch(() => {}); }
  });
}

export function restoreSnapshot<T>(key: string, open: Open): Promise<T | null> {
  return schedule(key, false, async () => {
    const folder = await root(key);
    if (paged(key)) return await pagesV2.read(key, pageIo(key, folder, open)) as T | null;
    const names = await fs.readDirectoryAsync(folder).catch(() => [] as string[]);
    const generation = names.filter((name) => /^\d{13}-[a-f0-9-]{36}$/i.test(name)).sort().pop();
    if (!generation) return null;
    return await readPages(key, async (part) => {
      const id = generation + "/" + part;
      return open(key + "/" + id, await fs.readAsStringAsync(folder + id));
    }) as T;
  });
}
export function forgetSnapshot(key: string) {
  // Forgotten now (a write under way is then not remembered) and again in its turn, after any queued write.
  pagesV2.forget(key);
  return schedule(key, true, async () => { pagesV2.forget(key); await erase(await root(key)); });
}

// ---- v2 (catalogue-delta spec §10.2) ----
// Write order: the pages that changed (each sealed with its own name), then `manifest.pending`, moved to
// `manifest-<gen>`, then the older manifests, the v1 generation directories and the pages no manifest names are erased.
// A crash before the move leaves the previous manifest and its pages readable. The cursor is inside the manifest, so it
// never runs ahead of the data.
function pageIo(key: string, folder: string, open?: Open, seal?: Seal, current: () => boolean = () => true): PageIo {
  const pages = folder + "pages/";
  let bytes = 0;
  const latest = async () => (await fs.readDirectoryAsync(folder).catch(() => [] as string[])).filter((n) => MANIFEST.test(n)).sort().pop();
  return {
    async readManifest() {
      const name = await latest();
      if (!name || !open) return null;
      return open(key + "/manifest", await fs.readAsStringAsync(folder + name));
    },
    async readPage(name) {
      if (!open) throw Error("snapshot_page");
      return open(key + "/page/" + name, await fs.readAsStringAsync(pages + name));
    },
    async writePage(name, data) {
      if (!seal || !current()) throw Error("superseded");
      const ciphertext = await seal(key + "/page/" + name, data);
      bytes += ciphertext.length;
      if (bytes > LIMIT) throw Error("snapshot_limit");
      await fs.makeDirectoryAsync(pages, { intermediates: true }).catch(() => {});
      await fs.writeAsStringAsync(pages + name, ciphertext);
    },
    async writeManifest(manifest) {
      if (!seal || !current()) throw Error("superseded");
      const pending = folder + "manifest.pending";
      await fs.writeAsStringAsync(pending, await seal(key + "/manifest", manifest));
      const name = "manifest-" + Date.now().toString().padStart(13, "0") + "-" + randomUUID();
      await fs.moveAsync({ from: pending, to: folder + name });
      for (const other of await fs.readDirectoryAsync(folder)) {
        if (other !== name && (MANIFEST.test(other) || GENERATION.test(other) || other === "pending")) await erase(folder + other);
      }
    },
    async sweep(keep) {
      for (const name of await fs.readDirectoryAsync(pages).catch(() => [] as string[])) if (!keep.has(name)) await erase(pages + name);
    },
    async readV1(part) {
      if (!open) throw Error("snapshot_page");
      const names = await fs.readDirectoryAsync(folder).catch(() => [] as string[]);
      const generation = names.filter((name) => GENERATION.test(name)).sort().pop();
      if (!generation) return part === "index" ? Promise.reject(Error("no_snapshot")) : Promise.reject(Error("snapshot_page"));
      const id = generation + "/" + part;
      return open(key + "/" + id, await fs.readAsStringAsync(folder + id));
    },
  };
}

function persistPaged(key: string, value: unknown, seal: Seal) {
  return schedule(key, true, async (current) => {
    if (!current()) return;
    const folder = await root(key);
    await fs.makeDirectoryAsync(folder, { intermediates: true }).catch(() => {});
    try {
      await pagesV2.write(key, value, pageIo(key, folder, undefined, seal, current), current);
    } catch (problem) {
      if ((problem as Error)?.message === "superseded") return;
      throw problem;
    }
  });
}
