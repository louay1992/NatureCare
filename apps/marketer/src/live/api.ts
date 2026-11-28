import "react-native-url-polyfill/auto";
import { createClient, processLock } from "@supabase/supabase-js";
import { vault } from "./vault";
import { resolveServer } from "./config";
import type { Catalog, Item, Order, Profile, Quote, Submission } from "./model";
// Expo inlines EXPO_PUBLIC_* values only when they are read by these exact names.
export const server = resolveServer({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_KEY: process.env.EXPO_PUBLIC_SUPABASE_KEY,
});
export const client = createClient(server.url, server.key, {
  auth: {
    storageKey: server.sessionKey,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    lock: processLock,
    storage: {
      getItem: (key: string) => vault.get<string>(key),
      setItem: (key: string, value: string) => vault.set(key, value),
      removeItem: (key: string) => vault.remove(key),
    },
  },
});
export class ServerError extends Error {
  constructor(
    message: string,
    public definitive: boolean,
  ) {
    super(message);
  }
}
async function rpc<T>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error, status } = await client.rpc(name, args);
  if (error) {
    const transient =
      !status || status >= 500 || status === 408 || status === 429;
    throw new ServerError(
      transient
        ? "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة."
        : error.message,
      !transient && status !== 401 && status !== 403 && error.code !== "42501",
    );
  }
  return data as T;
}
export const service = {
  profile: () => rpc<Profile | null>("staff_my_profile"),
  catalog: () => rpc<Catalog>("commerce_catalog"),
  orders: () => rpc<Order[]>("commerce_my_orders"),
  quote: (province: string, area: string, items: Item[]) =>
    rpc<Quote>("commerce_quote_order", {
      p_province: province,
      p_area: area,
      p_items: items,
    }),
  submit: (payload: Submission) =>
    rpc<string>("commerce_submit_order", payload),
};
