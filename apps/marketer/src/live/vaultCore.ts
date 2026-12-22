// The vault's rules shared by the phone (vault.ts) and the browser (vault.web.ts), kept free of native imports so the
// node tests can run them. An entry that can no longer be opened (another key sealed it, or it is damaged) is not an
// error the marketer can do anything about: it is removed and read as "nothing saved", so no screen ever waits on it.

/** Opens a stored entry; on a failure to open it, forgets it and answers null. */
export async function openOrForget<T>(open: () => Promise<T | null>, forget: () => Promise<void>): Promise<T | null> {
  try {
    return await open();
  } catch {
    await forget().catch(() => {});
    return null;
  }
}

/** One sealed entry in the browser: AES-GCM with its own nonce, bound to its logical name. */
export type SealedRecord = { v: 2; iv: Uint8Array; data: ArrayBuffer };

/** Where the browser keeps the key and the sealed entries (IndexedDB in the app, memory in tests). */
export type SealedStore = {
  /** The one key of this origin, created on the first call and shared by every tab and launch. */
  key(): Promise<CryptoKey>;
  read(name: string): Promise<unknown>;
  write(name: string, record: SealedRecord): Promise<void>;
  delete(name: string): Promise<void>;
  /** The entry names that start with `prefix` (the copy's page records, cataloguePages.ts recordPageIo). */
  names?(prefix: string): Promise<string[]>;
};

export const VAULT_LIMIT = 6 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function isRecord(value: unknown): value is SealedRecord {
  const record = value as SealedRecord | null;
  return !!record && record.v === 2 && record.iv instanceof Uint8Array && record.data instanceof ArrayBuffer;
}

/** The kind of an entry whose loss she should hear about: an order kept offline (outbox), an order being sent (send),
 *  the cart and customer of an order in progress (draft), a money operation waiting for its answer (invest). */
export function criticalEntry(name: string): "outbox" | "send" | "draft" | "invest" | "supervisor-money" | null {
  const kind = name.split(".")[0];
  // supervisor-money: a supervisor's reward or voucher whose answer was not confirmed (NC355-99).
  return kind === "outbox" || kind === "send" || kind === "draft" || kind === "invest" || kind === "supervisor-money" ? kind : null;
}

/** What the browser throws on a transaction once it closed the IndexedDB connection: WebKit's «Connection to Indexed
 *  Database server lost» after a home-screen app resumes, a connection closed while site data is cleared. */
function connectionLost(problem: unknown) {
  const name = (problem as { name?: unknown } | null)?.name;
  return name === "InvalidStateError" || name === "UnknownError" || name === "TransactionInactiveError";
}

/** Runs a vault transaction; on a closed connection, drops it (reset) and tries once more on a new one. */
export async function retryWhenConnectionLost<T>(task: () => Promise<T>, reset: () => void): Promise<T> {
  try {
    return await task();
  } catch (problem) {
    if (!connectionLost(problem)) throw problem;
    reset();
    return task();
  }
}

/** The store the browser vault uses: IndexedDB when the browser gives it, else memory for this page only (Safari's
 *  «Block All Cookies», a locked-down private window). `ephemeral` tells the sign-in page to say so. */
export async function chooseStore(durable: () => SealedStore, subtle: SubtleCrypto): Promise<{ store: SealedStore; ephemeral: boolean }> {
  try {
    const store = durable();
    await store.key();
    return { store, ephemeral: false };
  } catch {
    return { store: memoryStore(subtle), ephemeral: true };
  }
}

/** The browser vault over a store and WebCrypto: same API as the phone's, values are JSON. An entry that cannot be
 *  opened is passed to `unreadable` (a diagnostic report) before it is forgotten. */
export function createSealedVault(store: SealedStore, subtle: SubtleCrypto, random: (bytes: Uint8Array) => Uint8Array,
  unreadable?: (name: string) => void) {
  return {
    async set(key: string, value: unknown) {
      const text = JSON.stringify({ key, value });
      if (text.length > VAULT_LIMIT) throw Error("حجم النسخة المحلية كبير");
      const iv = random(new Uint8Array(12));
      const data = await subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: encoder.encode(key) },
        await store.key(), encoder.encode(text));
      await store.write(key, { v: 2, iv, data });
    },
    async get<T>(key: string): Promise<T | null> {
      const record = await store.read(key);
      if (record === undefined || record === null) return null;
      // The key is read outside the guard: a store that cannot answer now is not a reason to drop her data.
      const secret = await store.key();
      return openOrForget<T>(async () => {
        if (!isRecord(record)) throw Error("unreadable");
        const plain = await subtle.decrypt({ name: "AES-GCM", iv: record.iv as BufferSource, additionalData: encoder.encode(key) },
          secret, record.data);
        const result = JSON.parse(decoder.decode(plain)) as { key?: unknown; value?: unknown };
        if (result.key !== key) throw Error("unreadable");
        return result.value as T;
      }, () => { try { unreadable?.(key); } catch { /* a report never blocks the read */ } return store.delete(key); });
    },
    async remove(key: string) {
      await store.delete(key);
    },
  };
}

/** A store in memory, for tests and for a browser that refuses IndexedDB (nothing outlives the page there). */
export function memoryStore(subtle: SubtleCrypto): SealedStore & { entries: Map<string, unknown> } {
  const entries = new Map<string, unknown>();
  let secret: Promise<CryptoKey> | undefined;
  return {
    entries,
    key: () => (secret ??= subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) as Promise<CryptoKey>),
    read: async (name) => entries.get(name),
    write: async (name, record) => { entries.set(name, record); },
    delete: async (name) => { entries.delete(name); },
    names: async (prefix) => [...entries.keys()].filter((name) => name.startsWith(prefix)),
  };
}

/** Moves the earlier browser vault's entries into the new one. Those entries were sealed by expo-crypto's web build
 *  (AES-GCM, base64 of a 12-byte nonce then ciphertext and tag, no associated data) with a hex key kept in
 *  sessionStorage: in the same tab after the update (a reload) the key is still there and every entry is re-sealed with
 *  `keep`; once the tab closed it is gone. Answers the names that could not be opened (lost). */
export async function migrateLegacy(entries: Map<string, string>, hexKey: string | null, subtle: SubtleCrypto,
  keep: (name: string, value: unknown) => Promise<void>): Promise<string[]> {
  const lost: string[] = [];
  let key: CryptoKey | null = null;
  if (hexKey && /^[0-9a-f]{64}$/i.test(hexKey)) {
    const raw = new Uint8Array(32);
    for (let i = 0; i < 32; i++) raw[i] = parseInt(hexKey.slice(i * 2, i * 2 + 2), 16);
    key = await subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]).catch(() => null);
  }
  for (const [name, sealed] of entries) {
    try {
      if (!key) throw Error("no key");
      const bytes = Uint8Array.from(atob(sealed), (c) => c.charCodeAt(0));
      if (bytes.length < 12 + 16) throw Error("short");
      const plain = await subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
      const result = JSON.parse(decoder.decode(plain)) as { key?: unknown; value?: unknown };
      if (result.key !== name) throw Error("unreadable");
      await keep(name, result.value);
    } catch {
      lost.push(name);
    }
  }
  return lost;
}

/** Earlier browser builds sealed entries in localStorage with a key kept in sessionStorage, so they cannot be opened
 *  after the tab closed. Lists those entries (logical names) for removal. */
export function legacyEntries(names: Iterable<string>, prefix: string): string[] {
  const found: string[] = [];
  for (const name of names) if (name.startsWith(prefix) && name !== prefix + "key") found.push(name.slice(prefix.length));
  return found;
}
