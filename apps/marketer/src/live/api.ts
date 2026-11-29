import "react-native-url-polyfill/auto";
import { createClient, processLock } from "@supabase/supabase-js";
import { vault } from "./vault";
import { resolveServer } from "./config";
import type { Catalog, Item, Order, OrderEvent, Profile, Quote, Statement, Submission } from "./model";
// Expo inlines EXPO_PUBLIC_* values only when they are read by these exact names.
export const server = resolveServer({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_KEY: process.env.EXPO_PUBLIC_SUPABASE_KEY,
  EXPO_PUBLIC_ACCEPTANCE_LOCAL: process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL,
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
// A request never waits forever: on Android a connection that died while the network dropped can otherwise hang.
const REQUEST_TIMEOUT_MS = 15000;
async function rpc<T>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let result;
  try {
    result = await client.rpc(name, args).abortSignal(controller.signal);
  } finally {
    clearTimeout(timer);
  }
  const { data, error, status } = result;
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
export type Registration = { request: string; code: string; name: string; phone: string; province_id: string; password: string };
// Self-registration goes through the marketer-register Edge Function; the app holds only the public key.
async function register(body: Registration): Promise<void> {
  const { data, error } = await client.functions.invoke("marketer-register", { body });
  if (!error && data?.created) return;
  let message = "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.";
  let definitive = false;
  const response = (error as { context?: Response } | null)?.context;
  if (response && typeof response.json === "function") {
    const payload = await response.json().catch(() => null);
    if (payload?.error) message = payload.error;
    definitive = response.status >= 400 && response.status < 500;
  }
  throw new ServerError(message, definitive);
}
// After a recovery: set her own password, then let the server confirm the stored password really changed.
async function changePassword(password: string): Promise<boolean> {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new ServerError(/same|different/i.test(error.message) ? "اختاري كلمة مختلفة عن الكلمة المؤقتة." : "تعذّر حفظ كلمة المرور. أعيدي المحاولة.", false);
  const state = await rpc<{ must_change_password: boolean }>("staff_password_changed");
  return !state.must_change_password;
}
export const service = {
  register,
  changePassword,
  provinces: () => rpc<{ id: string; name: string }[]>("marketer_register_provinces"),
  profile: () => rpc<Profile | null>("staff_my_profile"),
  catalog: () => rpc<Catalog>("commerce_catalog"),
  orders: () => rpc<Order[]>("commerce_my_orders"),
  statement: () => rpc<Statement>("earnings_my_statement"),
  requestWithdrawal: (id: string, amount: number) => rpc<Statement>("earnings_request_withdrawal", { p_id: id, p_amount: amount }),
  orderEvents: (order: string) => rpc<OrderEvent[]>("commerce_my_order_events", { p_order: order }),
  quote: (province: string, area: string, items: Item[]) =>
    rpc<Quote>("commerce_quote_order", {
      p_province: province,
      p_area: area,
      p_items: items,
    }),
  // The same request id makes a repeat safe: the server returns the order it already created. One immediate retry
  // after a connection failure (timeout, dropped network) confirms the send without a second tap.
  submit: async (payload: Submission) => {
    try {
      return await rpc<string>("commerce_submit_order", payload);
    } catch (e) {
      if (!(e instanceof ServerError) || e.definitive) throw e;
      return rpc<string>("commerce_submit_order", payload);
    }
  },
};
