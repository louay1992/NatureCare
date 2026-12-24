// The browser's shelf for the stores it keeps (storeCopy.ts): IndexedDB, so a store of thousands of products is read and
// written off the page's thread and never takes the room of her cart (localStorage). Blocked or full, nothing is kept and
// the store is read from the server, as on a first visit. The phone has shelf.ts.
import type { Shelf } from "./storeCopy";

const DATABASE = "naturecare-customer", TEXTS = "texts";
let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => { opening.result.createObjectStore(TEXTS); };
    opening.onsuccess = () => {
      const db = opening.result;
      // A newer build in another tab, or a browser that closed it (site data cleared): opened again at the next use.
      db.onversionchange = () => { db.close(); database = undefined; };
      db.onclose = () => { database = undefined; };
      resolve(db);
    };
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => reject(Error("blocked"));
  }).catch((problem) => { database = undefined; throw problem; }));
}
/** One transaction: what `work` asks for is all done, or none of it is. */
async function run<T>(mode: IDBTransactionMode, work: (texts: IDBObjectStore) => IDBRequest<T>[]): Promise<T[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    let asked: IDBRequest<T>[] = [];
    let tx: IDBTransaction;
    try { tx = db.transaction(TEXTS, mode); } catch (problem) { database = undefined; reject(problem); return; }
    tx.oncomplete = () => resolve(asked.map((r) => r.result));
    tx.onerror = tx.onabort = () => reject(tx.error);
    asked = work(tx.objectStore(TEXTS));
  });
}

export const shelf: Shelf = {
  get: async (keys) => (await run<string | undefined>("readonly", (t) => keys.map((k) => t.get(k)))).map((v) => v ?? null),
  put: async (entries) => { await run<IDBValidKey>("readwrite", (t) => entries.map(([k, v]) => t.put(v, k))); },
  drop: async (keys) => { await run<undefined>("readwrite", (t) => keys.map((k) => t.delete(k))); },
  keys: async () => (await run<IDBValidKey[]>("readonly", (t) => [t.getAllKeys()]))[0].map(String),
  piece: Infinity, room: 12_000_000, stores: 4,
};
