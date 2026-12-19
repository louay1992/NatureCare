import * as fs from "expo-file-system/legacy";
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from "expo-crypto";
import { readPages, snapshotQueue, writePages } from "./cataloguePages";

type Seal = (name: string, value: unknown) => Promise<string>;
type Open = (name: string, raw: string) => Promise<unknown>;
const schedule = snapshotQueue();
const erase = (path: string) => fs.deleteAsync(path, { idempotent: true });
async function root(key: string) {
  if (!fs.cacheDirectory) throw Error("no_cache");
  return fs.cacheDirectory + "nc-snapshots/" + await digestStringAsync(CryptoDigestAlgorithm.SHA256, key) + "/";
}

// Reconstructible, encrypted cache only. An interrupted write leaves the last
// committed directory readable. Each page is bound to the account AND generation.
export function persistSnapshot(key: string, value: unknown, seal: Seal) {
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
  return schedule(key, true, async () => erase(await root(key)));
}
