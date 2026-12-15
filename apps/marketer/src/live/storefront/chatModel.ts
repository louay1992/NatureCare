export type ChatOrderRef = { id: string; no: number; status: string; customer: string };
export type ChatOrder = ChatOrderRef & {
  at: string; items: { name: string; qty: number; returned: number }[];
};
export type ChatMessage = {
  id: string; at: string; body: string; mine: boolean; read: boolean;
  readAt?: string | null; order?: ChatOrderRef | null;
};
export type ChatPage = {
  thread: string; name: string; online: boolean; lastSeen?: string | null;
  messages: ChatMessage[]; receipts?: Record<string, string> | null;
};
export type ChatAttempt = { body: string; key: string; order?: string };
export type OrderPanel = { mode: "find" } | { mode: "detail"; id: string };

export function chatAttempt(previous: ChatAttempt | undefined, draft: string, order: ChatOrderRef | undefined,
  makeKey: () => string): ChatAttempt | undefined {
  const body = draft.trim() || (order ? "لنراجع الطلب رقم " + order.no + " معاً." : "");
  if (!body) return undefined;
  return previous?.body === body && previous.order === order?.id ? previous : { body, key: makeKey(), order: order?.id };
}

/** A missing overlap means 50+ new messages arrived. Start paging from the new window
 * instead of stitching two unrelated slices together and losing the messages in between. */
export function mergeChat(previous: ChatPage | undefined, data: ChatPage, before?: string) {
  const fresh = new Set(data.messages.map(m => m.id));
  const reset = !previous || previous.thread !== data.thread || (!before && !fresh.has(previous.messages[0]?.id));
  const retained = reset ? [] : previous.messages.filter(m => !fresh.has(m.id)).map(m => {
    const readAt = m.mine && !m.read && data.receipts?.[m.id];
    return readAt ? { ...m, read: true, readAt } : m;
  });
  const messages = before ? [...retained, ...data.messages] : [...data.messages, ...retained];
  return { page: { ...data, messages }, reset };
}
