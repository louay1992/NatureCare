// The vault in the browser (web.nature-care.net, a Safari or Chrome tab and the home-screen app): one AES-GCM key that
// cannot be exported, created once with WebCrypto and kept as a CryptoKey object in IndexedDB beside the sealed
// entries. Every tab and every launch of the installed app opens the same data, and the key and the data live and go
// together. Metro picks this file for the web; the phone keeps vault.ts (SecureStore key, AsyncStorage entries).
import { diagnostics } from "../diagnostics";
import { createSnapshotPages, snapshotQueue, type PageIo } from "./cataloguePages";
import { chooseStore, createSealedVault, criticalEntry, legacyEntries, migrateLegacy, retryWhenConnectionLost,
  type SealedRecord, type SealedStore } from "./vaultCore";

const PREFIX = "nc-marketer-v2:";
const DATABASE = "naturecare-marketer";
const KEYS = "keys", SEALED = "sealed", KEY_ID = "vault";

function request<T>(action: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    action.onsuccess = () => resolve(action.result);
    action.onerror = () => reject(action.error);
  });
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => {
      const db = opening.result;
      if (!db.objectStoreNames.contains(KEYS)) db.createObjectStore(KEYS);
      if (!db.objectStoreNames.contains(SEALED)) db.createObjectStore(SEALED);
    };
    opening.onsuccess = () => {
      const db = opening.result;
      // Another tab with a newer build asks for an upgrade: let it, and reopen on the next call.
      db.onversionchange = () => { db.close(); forget(db); };
      // The browser closed the connection itself (site data cleared, WebKit's IndexedDB server lost after the
      // home-screen app resumed): the next call opens a new one instead of failing until she kills the app.
      db.onclose = () => forget(db);
      resolve(db);
    };
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => reject(Error("blocked"));
  });
}

let database: Promise<IDBDatabase> | undefined;
let current: IDBDatabase | undefined;
function forget(db?: IDBDatabase) {
  if (db && current && db !== current) return;
  try { current?.close(); } catch { /* already closed */ }
  current = undefined;
  database = undefined;
}
const db = () => (database ??= openDatabase().then((opened) => { current = opened; return opened; })
  .catch((problem) => { database = undefined; throw problem; }));

function indexedStore(): SealedStore {
  let secret: Promise<CryptoKey> | undefined;
  async function keyOnce() {
    const candidate = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) as CryptoKey;
    return retryWhenConnectionLost(async () => {
      // One read-write transaction: when two tabs start together, the first key written is the one both keep.
      const tx = (await db()).transaction(KEYS, "readwrite");
      const keys = tx.objectStore(KEYS);
      const existing = await request(keys.get(KEY_ID)) as CryptoKey | undefined;
      if (existing) return existing;
      keys.put(candidate, KEY_ID);
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
      return candidate;
    }, () => forget());
  }
  function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
    return retryWhenConnectionLost(async () => request(action((await db()).transaction(SEALED, mode).objectStore(SEALED))), () => forget());
  }
  return {
    key: () => (secret ??= keyOnce().catch((problem) => { secret = undefined; throw problem; })),
    read: (name) => run("readonly", (store) => store.get(name)),
    write: async (name, record: SealedRecord) => { await run("readwrite", (store) => store.put(record, name)); },
    delete: async (name) => { await run("readwrite", (store) => store.delete(name)); },
  };
}

// A browser that refuses IndexedDB (Safari's «Block All Cookies», a locked-down private window) keeps the vault in
// memory for this page only; vaultIsEphemeral() lets the sign-in page say that she will sign in every time.
let backing: Promise<{ store: SealedStore; ephemeral: boolean }> | undefined;
function choice() {
  backing ??= chooseStore(indexedStore, crypto.subtle);
  return backing;
}
async function store() {
  return (await choice()).store;
}

/** A lost order or money draft is told to diagnostics (by its kind only), so a loss is never silent. */
function reportUnreadable(name: string, cause: "unreadable" | "earlier_vault") {
  const kind = criticalEntry(name);
  if (!kind) return;
  try { diagnostics.capture(Error("vault_entry_lost"), { category: "vault", operation: kind, cause }); } catch { /* never blocks */ }
}

const sealed = createSealedVault({
  key: async () => (await migrated()).key(),
  read: async (name) => (await migrated()).read(name),
  write: async (name, record) => (await migrated()).write(name, record),
  delete: async (name) => (await migrated()).delete(name),
}, crypto.subtle, (bytes) => { crypto.getRandomValues(bytes as Uint8Array<ArrayBuffer>); return bytes; },
(name) => reportUnreadable(name, "unreadable"));

// The earlier browser vault (localStorage entries, key in sessionStorage). In the same tab after the update (a
// reload) the key is still there: every entry is re-sealed here, so an order kept offline or a money draft survives.
// Once the tab closed the key is gone: those entries are removed and the sign-in page explains why she signs in once.
let cleared: string[] = [];
let migration: Promise<SealedStore> | undefined;
function migrated() {
  migration ??= (async () => {
    const target = await store();
    try {
      const names: string[] = [];
      for (let i = 0; i < localStorage.length; i++) { const name = localStorage.key(i); if (name) names.push(name); }
      const legacy = new Map<string, string>();
      for (const name of legacyEntries(names, PREFIX)) legacy.set(name, localStorage.getItem(PREFIX + name) || "");
      if (legacy.size) {
        const direct = createSealedVault(target, crypto.subtle, (bytes) => { crypto.getRandomValues(bytes as Uint8Array<ArrayBuffer>); return bytes; });
        cleared = await migrateLegacy(legacy, sessionStorage.getItem(PREFIX + "key"), crypto.subtle, (name, value) => direct.set(name, value));
        for (const name of cleared) reportUnreadable(name, "earlier_vault");
        for (const name of legacy.keys()) localStorage.removeItem(PREFIX + name);
      }
      sessionStorage.removeItem(PREFIX + "key");
    } catch { /* storage refused: nothing to move */ }
    return target;
  })();
  return migration;
}

// The copy of a workspace (catalogue-delta spec §10.2): pages plus a manifest, each its own sealed record, so that a
// catalogue of 5,200 products is kept at all (one 8.5 MB record was refused by VAULT_LIMIT and every launch downloaded it
// again) and a sync that changes a few products writes a few pages. Pages first, then the manifest, then the pages the
// earlier manifest alone named; a crash leaves the earlier copy readable. Deviation from §10.2: the records are written
// one by one (each is sealed with WebCrypto, which cannot run inside one IndexedDB transaction); a crash between the
// pages and the manifest can leave unnamed pages behind until the account's copy is removed.
const webPages = createSnapshotPages();
const snapshots = snapshotQueue();
const paged = (key: string) => key.startsWith("workspace.");
const manifestRecord = (key: string) => "snap:" + key + ":manifest";
const pageRecord = (key: string, name: string) => "snap:" + key + ":page:" + name;
type NamedManifest = { pages?: Record<string, string[]> };
const namesOf = (manifest: unknown) => new Set(Object.values((manifest as NamedManifest | null)?.pages ?? {}).flat());
/** The page names of each key's last committed manifest (read once when unknown). */
const committed = new Map<string, Set<string>>();
async function committedNames(key: string) {
  let names = committed.get(key);
  if (!names) { names = namesOf(await sealed.get(manifestRecord(key)).catch(() => null)); committed.set(key, names); }
  return names;
}
function webIo(key: string, current: () => boolean = () => true): PageIo {
  return {
    readManifest: () => sealed.get(manifestRecord(key)),
    async readPage(name) {
      const page = await sealed.get(pageRecord(key, name));
      if (page === null) throw Error("snapshot_page");
      return page;
    },
    async writePage(name, data) {
      if (!current()) throw Error("superseded");
      await sealed.set(pageRecord(key, name), data);
    },
    async writeManifest(manifest) {
      if (!current()) throw Error("superseded");
      await committedNames(key);
      await sealed.set(manifestRecord(key), manifest);
      // The single record of an earlier version goes with the first paged copy.
      await sealed.remove(key).catch(() => {});
    },
    async sweep(keep) {
      const before = await committedNames(key);
      committed.set(key, keep);
      for (const name of before) if (!keep.has(name)) await sealed.remove(pageRecord(key, name)).catch(() => {});
    },
  };
}

export const vault = {
  set: (key: string, value: unknown) => (paged(key)
    ? snapshots(key, true, async (current) => {
      if (!current()) return;
      try { await webPages.write(key, value, webIo(key, current), current); } catch (problem) {
        if ((problem as Error)?.message !== "superseded") throw problem;
      }
    })
    : sealed.set(key, value)),
  get: <T>(key: string): Promise<T | null> => (paged(key)
    ? snapshots(key, false, async () => {
      const copy = await webPages.read(key, webIo(key));
      return (copy ?? await sealed.get<T>(key)) as T | null;
    })
    : sealed.get<T>(key)),
  remove: (key: string) => (paged(key)
    ? snapshots(key, true, async () => {
      webPages.forget(key);
      const names = await committedNames(key);
      committed.delete(key);
      for (const name of names) await sealed.remove(pageRecord(key, name)).catch(() => {});
      await sealed.remove(manifestRecord(key));
      await sealed.remove(key);
    })
    : sealed.remove(key)),
};

/** The logical names the earlier browser vault left unreadable and this launch removed (once per browser). */
export async function legacyVaultCleared(): Promise<string[]> {
  await migrated();
  return cleared;
}

/** True when this browser refuses to keep the vault (memory only): she is signed out by every reload or relaunch, and
 *  Google's round trip cannot keep its PKCE verifier across the page change. */
export async function vaultIsEphemeral(): Promise<boolean> {
  return (await choice()).ephemeral;
}

/** Asks the browser to keep this origin's storage under pressure (Safari's purge of script storage, Chrome's eviction).
 *  Called after she signs in; a refusal changes nothing. */
export async function requestDurableStorage(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) === true;
  } catch {
    return false;
  }
}
