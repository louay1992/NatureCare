import { Buffer } from "buffer";
import { client, server, requestRpc, rpc } from "./api";
import { createClient } from "@supabase/supabase-js";
import { decodeHomeLayout, type HomeLayout } from "./storefront/personalHome";
import type { Activity, RepeatOrder } from "./storefront/activity";
import type { PricingRequest } from "./storefront/fulfilment";
import type { WalletStatement } from "./storefront/walletRecords";

export type Account = { id: string; name: string; phone: string; avatar_path: string | null };
export type SavedProfits = Record<string, number>;

export const marketerAccount = () => rpc<Account>("marketer_account");
export const updateProfile = (name?: string, hasAvatar?: boolean) =>
  rpc<Account>("marketer_update_profile", { p_name: name ?? null, p_avatar: hasAvatar ?? null });
export const savedProfits = () => rpc<SavedProfits>("marketer_profit_preferences");
export const saveProductProfit = (id: string, amount: number | null) =>
  rpc<null>("marketer_save_profit", { p_product: id, p_amount: amount });
export const homePreferences = () => rpc<unknown>("marketer_home_preferences").then(decodeHomeLayout);
// «الأهم أولاً» travels with the panels (20261208150000_marketer_home_stage.sql); an older server takes the panels only.
export async function saveHomePreferences(layout: HomeLayout) {
  const { error } = await requestRpc("marketer_save_home_layout", { p_cards: layout.cards, p_goal: layout.goal, p_smart: layout.smart });
  if (error?.code === "PGRST202") return rpc<null>("marketer_save_home_preferences", { p_cards: layout.cards, p_goal: layout.goal });
  if (error) throw Error("تعذّر حفظ بطاقاتك. تحقّقي من الاتصال وحاولي من جديد.");
  return null;
}

export async function loadWallet(): Promise<WalletStatement | null> {
  const { data, error } = await requestRpc("earnings_my_statement");
  if (error?.code === "PGRST202") return null;
  if (error) throw Error("تعذّر تحميل الرصيد. حاولي مجدداً.");
  if (!data || typeof data.balance !== "number" || !Number.isFinite(data.balance) ||
      typeof data.held !== "number" || !Array.isArray(data.entries) || !Array.isArray(data.withdrawals)) {
    throw Error("تعذّرت قراءة بيانات سجل الرصيد.");
  }
  return data as WalletStatement;
}
export const askForWithdrawal = (id: string, amount: number, area?: string, fee?: number) =>
  area && fee != null
    ? rpc<WalletStatement>("marketer_request_pickup", { p_id: id, p_amount: amount, p_area: area, p_fee: fee })
    : rpc<WalletStatement>("earnings_request_withdrawal", area ? { p_id: id, p_amount: amount, p_area: area } : { p_id: id, p_amount: amount });

export async function loadActivity(): Promise<Activity | undefined> {
  const { data, error } = await requestRpc("marketer_activity");
  if (error?.code === "PGRST202") return undefined;
  if (error) throw Error("تعذّر تحميل الإشعارات. أعيدي المحاولة.");
  if (!data || !Array.isArray(data.notices) || !Array.isArray(data.followups)) return undefined;
  return data as Activity;
}

// «قراءة الجميع» sends the newest notice on her screen, so one arriving meanwhile stays unread (server 20261206170000).
export const readNotice = (id: string | null, until?: string) =>
  rpc<void>("marketer_read_notice", until && !id ? { p_notice: null, p_until: until } : { p_notice: id });
export const confirmCustomer = (order: string, attempt: string) =>
  rpc<void>("marketer_confirm_customer", { p_order: order, p_attempt: attempt });
export const loadRepeatOrder = (order: string) => rpc<RepeatOrder>("marketer_repeat_order", { p_order: order });

export async function pendingPricing(): Promise<PricingRequest[]> {
  const { data, error } = await requestRpc("marketer_order_edit_requests");
  if (error && error.code !== "PGRST202") throw Error("تعذّر تحميل طلبات التسعير.");
  return Array.isArray(data) ? data : [];
}

export const decidePricing = (id: string, accept: boolean, profits: Record<string, number>, note: string, remember: boolean) =>
  rpc<{ status: "approved" | "rejected"; total?: number }>("marketer_decide_order_edit", {
    p_request: id, p_accept: accept, p_profits: profits, p_note: note || null, p_remember: remember,
  });

const photos = () => client.storage.from("marketer-avatars");
export async function avatarUrl(path: string | null) {
  if (!path) return undefined;
  return (await photos().createSignedUrl(path, 15 * 60)).data?.signedUrl;
}
export async function uploadAvatar(owner: string, base64: string) {
  return uploadAvatarBytes(owner, Uint8Array.from(Buffer.from(base64, "base64")));
}
/** The web build crops and re-encodes the photo itself (media/webImage.ts) and hands over its JPEG bytes. */
export async function uploadAvatarBytes(owner: string, bytes: Uint8Array) {
  if (!bytes.length || bytes.length > 2 * 1024 * 1024 || bytes[0] !== 255 || bytes[1] !== 216) {
    throw Error("اختاري صورة JPG بحجم لا يتجاوز 2 ميغابايت.");
  }
  const result = await photos().upload(owner + "/avatar.jpg", bytes.buffer as ArrayBuffer, { upsert: true, contentType: "image/jpeg" });
  if (result.error) throw Error("تعذّر رفع الصورة. حاولي مجدداً.");
}

export async function changePhone(phone: string, password: string) {
  const { data, error } = await client.functions.invoke("marketer-change-phone", { body: { phone, password } });
  if (error || !data?.changed) {
    const detail = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
    throw Error(detail?.error || "تعذّر تغيير رقم الموبايل.");
  }
  // The identity is unchanged. Refresh its claims to replace the login alias in the local session.
  await client.auth.refreshSession().catch(() => {});
}

export async function changePassword(current: string, next: string) {
  const { data } = await client.auth.getUser();
  if (!data.user?.email) throw Error("أعيدي تسجيل الدخول.");
  const verifier = createClient(server.url, server.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const checked = await verifier.auth.signInWithPassword({ email: data.user.email, password: current });
  if (checked.error || checked.data.user?.id !== data.user.id) throw Error("تعذّر التحقق من كلمة المرور الحالية.");
  try {
    const { error } = await client.auth.updateUser({ password: next });
    if (error) throw Error("تعذّر تغيير كلمة المرور. اختاري كلمة مختلفة وحاولي مجدداً.");
  } finally {
    await verifier.auth.signOut({ scope: "local" }).catch(() => {});
  }
}
