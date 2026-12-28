// Two entry points share a single lookup token per owner. No recipient data or
// automatic dispatch is kept on the device. Only an explicit submit can write.
type Store = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
};

export function courierRecovery<T>(store: Store, lookup: (id: string) => Promise<T | null>) {
  const key = (owner: string) => "invest.courier." + owner;
  return {
    async restore(owner: string) {
      const id = await store.get<string>(key(owner));
      if (id == null) return null;
      if (typeof id !== "string" || !id) throw Error("تعذّر التحقق من مرجع طلب الإيداع.");
      return { id, order: await lookup(id) };
    },
    remember(owner: string, id: string) {
      return store.set(key(owner), id);
    },
    async clear(owner: string, id: string) {
      if (await store.get<string>(key(owner)) === id) await store.remove(key(owner));
    },
  };
}
