// Her conversation with the store's seller: the four calls of docs/customer-chat-contract.md, the card a question carries,
// and what the device keeps of a message not sent yet. The server checks everything again: who she is, the store she
// follows, that the product is published there, and its price. The app sends ids, never a price.
import { emptyDraft, type ChatDraft } from "@naturecare/ui/src/chat/ChatComposer";
import type { ChatAttempt, ChatMessage, ChatProduct, ChatRoom, SendAnswer, Waiting } from "@naturecare/ui/src/chat/thread";
import { rpc, type StoreLine } from "./account";
import type { Entry } from "./catalog";
import { cardPrice, optionPrice, pictureOf, type OpenStore } from "./model";
import { chatStorageKey, forget, load, save } from "./storage";

export type ChatSync =
  | { ok: true; live: boolean; topic: string | null; seq: number; unread: number; room: ChatRoom | null; messages?: ChatMessage[]; delta?: boolean; more?: boolean }
  | { ok: false; code: "off" | "not_linked" | "linked_elsewhere"; current?: Pick<StoreLine, "code" | "display_name"> };
export const chatSync = (code: string, after: number | null, room: string | null, roomAfter: number | null) =>
  rpc<ChatSync>("customer_chat_sync", { p_code: code, p_after: after, p_room: room, p_room_after: roomAfter });
export const chatPage = (room: string, before: number) => rpc<{ ok: true; messages: ChatMessage[]; more: boolean } | { ok: false; code: string }>("customer_chat_page", { p_room: room, p_before: before });
export const chatSend = (code: string, a: ChatAttempt) => rpc<SendAnswer>("customer_chat_send", {
  p_code: code, p_key: a.key, p_body: a.body, p_product: a.product ? { product_id: a.product.product_id, option_id: a.product.option_id } : null, p_reply: a.reply?.id ?? null });
export const chatRead = (room: string, upto: number) => rpc<{ ok: true; seq: number | null; my_read: number } | { ok: false; code: string }>("customer_chat_read", { p_room: room, p_upto: upto });

/** The card above the field, from what is on screen now. The server takes its own when the message is sent. */
export function questionCard(store: OpenStore, entry: Entry, optionId?: string | null): ChatProduct {
  const { product: p } = entry, option = optionId ? p.options.find((o) => o.id === optionId) : undefined;
  const prices = new Set(p.options.map((o) => optionPrice(store, p, o)));
  return { product_id: p.id, option_id: option?.id ?? null, name: p.name, option: option?.value ?? null, image: pictureOf(p, option) ?? null,
    price: option ? optionPrice(store, p, option) : cardPrice(store, p).price, from: !option && prices.size > 1 };
}
/** Ready questions: they fill the field, she sends. */
export const suggestionsFor = (product: ChatProduct | null) => product
  ? ["هل هو متوفر الآن؟", "كيف يُستخدم؟", "هل يناسب البشرة الحساسة؟", "متى يصل إلى منطقتي؟"]
  : ["أريد منتجاً يناسب بشرتي", "ما العروض الموجودة الآن؟", "متى يصل الطلب إلى منطقتي؟"];

export type KeptChat = { draft: ChatDraft; waiting: Waiting[] };
export const GUEST = "guest";
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
/** Read back whatever is in the storage: anything that is not a draft is an empty one. */
export function readKept(raw: string | null): KeptChat {
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return { draft: emptyDraft, waiting: [] };
    const d = v.draft && typeof v.draft === "object" ? v.draft : {};
    const card = (p: ChatProduct | null | undefined) => (p && typeof p.product_id === "string" && typeof p.name === "string" ? p : null);
    const waiting = (Array.isArray(v.waiting) ? v.waiting : []).filter((w: Waiting) => w && typeof w.key === "string" && typeof w.body === "string" && typeof w.at === "string").slice(-20)
      .map((w: Waiting) => ({ ...w, product: card(w.product), reply: w.reply?.id ? w.reply : null }));
    return { draft: { body: text(d.body, 1200), product: card(d.product), reply: d.reply && typeof d.reply.id === "string" ? d.reply : null }, waiting };
  } catch { return { draft: emptyDraft, waiting: [] }; }
}
export const loadChat = async (code: string, who: string) => readKept(await load(chatStorageKey(code, who)));
export async function keepChat(code: string, who: string, kept: KeptChat) {
  const nothing = !kept.draft.body && !kept.draft.product && !kept.draft.reply && !kept.waiting.length;
  await (nothing ? forget(chatStorageKey(code, who)) : save(chatStorageKey(code, who), JSON.stringify(kept)));
}
