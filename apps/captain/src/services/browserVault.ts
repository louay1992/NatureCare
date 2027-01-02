import { Buffer } from "buffer";

// Web Crypto stores a non-exportable key by structured clone, never a raw key
// next to the ciphertext. One read/write transaction elects the first key
// across simultaneous launches from a browser tab and the installed app.
async function deviceKey(name: string): Promise<CryptoKey> {
  const prior = sessionStorage.getItem(name);
  const candidate = prior && /^[a-f0-9]{64}$/i.test(prior)
    ? await crypto.subtle.importKey("raw", new Uint8Array(Buffer.from(prior, "hex")), "AES-GCM", false, ["encrypt", "decrypt"])
    : await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const key = await new Promise<CryptoKey>((resolve, reject) => {
    const open = indexedDB.open("nc-captain-vault", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("keys", "readwrite");
        const store = tx.objectStore("keys");
        const read = store.get(name);
        tx.onabort = () => reject(tx.error ?? Error("تعذّر حفظ جلسة الكابتن"));
        tx.oncomplete = () => resolve(read.result ?? candidate);
        read.onsuccess = () => {
          if (read.result === undefined) store.add(candidate, name);
        };
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
  // An existing signed-in tab can upgrade without signing in again.
  if (prior) sessionStorage.removeItem(name);
  return key;
}

export function browserVault(name: string) {
  let pending: Promise<CryptoKey> | undefined;
  const key = () => pending ??= deviceKey(name).catch(error => {
    pending = undefined;
    throw error;
  });
  // Match Expo's combined format so active sessions and drafts remain readable.
  return {
    async seal(text: string) {
      const material = await key();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, material, new TextEncoder().encode(text));
      return Buffer.concat([iv, new Uint8Array(body)]).toString("base64");
    },
    async read(raw: string) {
      const material = await key();
      const bytes = new Uint8Array(Buffer.from(raw, "base64"));
      try {
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) }, material, bytes.subarray(12));
        return new TextDecoder().decode(plain);
      } catch {
        // Never erase another tab's session on a failed read.
        return null;
      }
    },
  };
}
