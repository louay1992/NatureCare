// The seller's side of the customer chat (docs/customer-chat-contract.md): she reads and answers the conversations of her
// own store. Ids only are sent for a product; its words and price are the server's.
import type { ChatAttempt, ChatMessage, ChatRoom, SendAnswer } from "@naturecare/ui/src/chat/thread";
import { rpc, ServerError } from "../api";
import type { InboxAnswer } from "./inbox";

export const chatInbox = (p: { after?: number | null; query?: string; unread?: boolean; before?: string | null; limit?: number } = {}) =>
  rpc<InboxAnswer>("seller_chat_inbox", { p_after: p.after ?? null, p_query: p.query?.trim() || null, p_unread: !!p.unread, p_before: p.before ?? null, p_limit: p.limit ?? 30 });
export type RoomAnswer = { ok: true; room: ChatRoom; messages: ChatMessage[]; delta?: boolean; more?: boolean } | { ok: false; code: string };
export const chatRoom = (room: string, p: { after?: number | null; before?: number | null } = {}) =>
  rpc<RoomAnswer>("seller_chat_room", { p_room: room, p_after: p.after ?? null, p_before: p.before ?? null, p_limit: 40 });
/** A refusal of the database is final; anything else may have arrived, and is asked again under the same key. */
export async function chatSend(room: string, a: ChatAttempt): Promise<SendAnswer> {
  try {
    return await rpc<SendAnswer>("seller_chat_send", { p_room: room, p_key: a.key, p_body: a.body,
      p_product: a.product ? { product_id: a.product.product_id, option_id: a.product.option_id } : null, p_reply: a.reply?.id ?? null });
  } catch (error) {
    if (error instanceof ServerError && !error.connection && error.status !== 401) throw Object.assign(error, { refused: true });
    throw error;
  }
}
export const chatRead = (room: string, upto: number) => rpc<{ ok: true; seq: number | null } | { ok: false; code: string }>("seller_chat_read", { p_room: room, p_upto: upto });
