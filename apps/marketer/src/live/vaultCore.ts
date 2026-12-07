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
};

export const VAULT_LIMIT = 6 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function isRecord(value: unknown): value is SealedRecord {
  const record = value as SealedRecord | null;
  return !!record && record.v === 2 && record.iv instanceof Uint8Array && record.data instanceof ArrayBuffer;
}

/** The browser vault over a store and WebCrypto: same API as the phone's, values are JSON. */
export function createSealedVault(store: SealedStore, subtle: SubtleCrypto, random: (bytes: Uint8Array) => Uint8Array) {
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
      }, () => store.delete(key));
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
  };
}

/** Earlier browser builds sealed entries in localStorage with a key kept in sessionStorage, so they cannot be opened
 *  after the tab closed. Lists those entries (logical names) for removal. */
export function legacyEntries(names: Iterable<string>, prefix: string): string[] {
  const found: string[] = [];
  for (const name of names) if (name.startsWith(prefix) && name !== prefix + "key") found.push(name.slice(prefix.length));
  return found;
}
