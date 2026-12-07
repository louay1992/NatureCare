// The vault in the browser (web.nature-care.net, a Safari or Chrome tab and the home-screen app): one AES-GCM key that
// cannot be exported, created once with WebCrypto and kept as a CryptoKey object in IndexedDB beside the sealed
// entries. Every tab and every launch of the installed app opens the same data, and the key and the data live and go
// together. Metro picks this file for the web; the phone keeps vault.ts (SecureStore key, AsyncStorage entries).
import { createSealedVault, legacyEntries, memoryStore, type SealedRecord, type SealedStore } from "./vaultCore";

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
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => reject(Error("blocked"));
  });
}

let database: Promise<IDBDatabase> | undefined;
const db = () => (database ??= openDatabase().catch((problem) => { database = undefined; throw problem; }));

function indexedStore(): SealedStore {
  let secret: Promise<CryptoKey> | undefined;
  async function keyOnce() {
    const candidate = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) as CryptoKey;
    // One read-write transaction: when two tabs start together, the first key written is the one both keep.
    const tx = (await db()).transaction(KEYS, "readwrite");
    const keys = tx.objectStore(KEYS);
    const existing = await request(keys.get(KEY_ID)) as CryptoKey | undefined;
    if (existing) return existing;
    keys.put(candidate, KEY_ID);
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
    return candidate;
  }
  async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
    return request(action((await db()).transaction(SEALED, mode).objectStore(SEALED)));
  }
  return {
    key: () => (secret ??= keyOnce().catch((problem) => { secret = undefined; throw problem; })),
    read: (name) => run("readonly", (store) => store.get(name)),
    write: async (name, record: SealedRecord) => { await run("readwrite", (store) => store.put(record, name)); },
    delete: async (name) => { await run("readwrite", (store) => store.delete(name)); },
  };
}

// A browser that refuses IndexedDB (rare: a locked-down private window) keeps the vault in memory for this page only.
let backing: Promise<SealedStore> | undefined;
function store() {
  backing ??= (async () => {
    clearLegacy();
    try {
      const indexed = indexedStore();
      await indexed.key();
      return indexed;
    } catch {
      return memoryStore(crypto.subtle);
    }
  })();
  return backing;
}

// Entries from the earlier browser vault (key in sessionStorage) are unreadable once the tab closed: removed once.
let cleared: string[] = [];
function clearLegacy() {
  try {
    const names: string[] = [];
    for (let i = 0; i < localStorage.length; i++) { const name = localStorage.key(i); if (name) names.push(name); }
    cleared = legacyEntries(names, PREFIX);
    for (const name of cleared) localStorage.removeItem(PREFIX + name);
    sessionStorage.removeItem(PREFIX + "key");
  } catch { /* storage refused: nothing to clear */ }
}

const sealed = createSealedVault({
  key: async () => (await store()).key(),
  read: async (name) => (await store()).read(name),
  write: async (name, record) => (await store()).write(name, record),
  delete: async (name) => (await store()).delete(name),
}, crypto.subtle, (bytes) => { crypto.getRandomValues(bytes as Uint8Array<ArrayBuffer>); return bytes; });

export const vault = {
  set: (key: string, value: unknown) => sealed.set(key, value),
  get: <T>(key: string): Promise<T | null> => sealed.get<T>(key),
  remove: (key: string) => sealed.remove(key),
};

/** The logical names the earlier browser vault left unreadable and this launch removed (once per browser). */
export async function legacyVaultCleared(): Promise<string[]> {
  await store();
  return cleared;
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
