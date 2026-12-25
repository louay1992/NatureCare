// One conversation between two people, as an app holds it (docs/customer-chat-contract.md): what the server has told, what
// is still on its way, and the rows a screen shows. Pure and without React, so both sides (the customer's app, the
// seller's) keep the same rules and both apps' tests run them. The server decides everything: the order (seq), who may
// write, the product card and what was read.

export type ChatProduct = {
  product_id: string; option_id: string | null; name: string; option: string | null; image: string | null;
  /** What a customer paid in that store when it was sent; `from` when no option was named and they differ. */
  price: number | null; from: boolean;
  now?: { state: "available" | "sold_out" | "hidden"; price: number | null };
};
export type ChatQuote = { id: string; mine: boolean; body: string; product: string | null };
export type ChatMessage = { id: string; seq: number; mine: boolean; at: string; body: string; key?: string | null; reply?: ChatQuote | null; product?: ChatProduct | null };
export type ChatRoom = { id: string; seq: number; unread: number; peer_read: number; my_read: number; can_send: boolean; why?: string | null; name?: string };
/** What she wrote and pressed send on. The key is the send's own for good: the same key never makes a second message. */
export type ChatAttempt = { key: string; body: string; product: ChatProduct | null; reply: ChatQuote | null; at: string };
/** `unsure`: no answer came, so it may have arrived; the same key asks again. `refused`: the server said why. */
export type Waiting = ChatAttempt & { state: "sending" | "unsure" | "refused"; code?: string };
export type SendAnswer = { ok: true; room: ChatRoom; message: ChatMessage; seq?: number | null } | { ok: false; code: string };

export const MAX_BODY = 1000;
/** The server's answer to these may change on its own; the rest needs other words or another place. */
export const CAN_RETRY = new Set(["slow_down", "off"]);

export type Thread = { room: ChatRoom | null; messages: ChatMessage[]; waiting: Waiting[]; /** Older ones wait on the server. */ more: boolean; ready: boolean };
export const emptyThread: Thread = { room: null, messages: [], waiting: [], more: false, ready: false };

/** Fresh messages into the held ones: one of each, by the room's own order. The fresher copy wins (a card's price now). */
export function merge(held: ChatMessage[], fresh: ChatMessage[]): ChatMessage[] {
  if (!fresh.length) return held;
  const all = new Map(held.map((m) => [m.id, m]));
  for (const m of fresh) all.set(m.id, m);
  return [...all.values()].sort((a, b) => a.seq - b.seq);
}
const laterRoom = (held: ChatRoom | null, next: ChatRoom | null) => {
  // Two answers may cross: nothing that was read becomes unread again.
  if (!next || !held || held.id !== next.id) return next;
  return { ...next, seq: Math.max(held.seq, next.seq), peer_read: Math.max(held.peer_read, next.peer_read), my_read: Math.max(held.my_read, next.my_read) };
};
const settle = (waiting: Waiting[], messages: ChatMessage[]) => {
  const kept = new Set(messages.map((m) => m.key).filter(Boolean));
  const left = waiting.filter((w) => !kept.has(w.key));
  return left.length === waiting.length ? waiting : left;
};

/** A read of the newest messages: `delta` adds to what is held; a full one replaces it (a gap too wide to fill). */
export function received(t: Thread, answer: { room: ChatRoom | null; messages: ChatMessage[]; delta?: boolean; more?: boolean }): Thread {
  const same = !!t.room && !!answer.room && t.room.id === answer.room.id;
  const delta = !!answer.delta && same;
  const messages = delta ? merge(t.messages, answer.messages) : answer.messages;
  return { room: laterRoom(same ? t.room : null, answer.room), messages, waiting: settle(t.waiting, messages), more: delta ? t.more : !!answer.more, ready: true };
}
export const olderReceived = (t: Thread, room: string, answer: { messages: ChatMessage[]; more: boolean }): Thread =>
  t.room?.id === room ? { ...t, messages: merge(t.messages, answer.messages), more: answer.more } : t;
export const sending = (t: Thread, attempt: ChatAttempt): Thread => ({ ...t, waiting: [...t.waiting.filter((w) => w.key !== attempt.key), { ...attempt, state: "sending" }] });
export function sent(t: Thread, answer: Extract<SendAnswer, { ok: true }>): Thread {
  const messages = merge(t.room?.id === answer.room.id ? t.messages : [], [answer.message]);
  return { ...t, room: laterRoom(t.room, answer.room), messages, waiting: settle(t.waiting, messages), ready: true };
}
export const stuck = (t: Thread, key: string, state: "unsure" | "refused", code?: string): Thread => ({ ...t, waiting: t.waiting.map((w) => (w.key === key ? { ...w, state, code } : w)) });
export const dropped = (t: Thread, key: string): Thread => ({ ...t, waiting: t.waiting.filter((w) => w.key !== key) });
export const readUpTo = (t: Thread, seq: number): Thread =>
  !t.room || seq <= t.room.my_read ? t : { ...t, room: { ...t.room, my_read: seq, unread: t.messages.filter((m) => !m.mine && m.seq > seq).length } };

/** «تمت القراءة» only when the other side saw it in an open conversation; there is no «delivered»: nothing proves it. */
export const statusOf = (m: ChatMessage, room: ChatRoom | null): "sent" | "read" => (room && room.peer_read >= m.seq ? "read" : "sent");

// ---- What the screen shows, from the top.
export type Row =
  | { kind: "day"; key: string; label: string }
  | { kind: "new"; key: string }
  | { kind: "message"; key: string; message: ChatMessage; /** The next one is by the same person, minutes apart. */ joined: boolean; status: "sent" | "read" | null }
  | { kind: "waiting"; key: string; waiting: Waiting };

const DAMASCUS = 3 * 3600000; // Syria keeps UTC+3 all year (since 2022).
const dayOf = (at: string | number) => Math.floor((new Date(at).getTime() + DAMASCUS) / 86400000);
const MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
/** «اليوم»، «أمس»، a weekday inside the last week, then the date (and its year when it is another). */
export function dayLabel(at: string, now: number): string {
  const day = dayOf(at), today = dayOf(now), local = new Date(new Date(at).getTime() + DAMASCUS);
  if (day === today) return "اليوم";
  if (day === today - 1) return "أمس";
  if (day < today && day > today - 7) return DAYS[local.getUTCDay()];
  const year = local.getUTCFullYear(), thisYear = new Date(now + DAMASCUS).getUTCFullYear();
  return `${local.getUTCDate()} ${MONTHS[local.getUTCMonth()]}${year === thisYear ? "" : ` ${year}`}`;
}
/** «٥:٠٧ م», by the clock of Damascus whatever the device's zone. */
export function hourLabel(at: string): string {
  const local = new Date(new Date(at).getTime() + DAMASCUS), h = local.getUTCHours();
  return `${h % 12 || 12}:${String(local.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`;
}
const TOGETHER = 5 * 60000;

/** `newFrom`: the first message that was unread when she opened the conversation, or null. */
export function rowsOf(t: Thread, { now, newFrom }: { now: number; newFrom: number | null }): Row[] {
  const rows: Row[] = [];
  let day = "", marked = false;
  const under = (at: string) => { const label = dayLabel(at, now); if (label !== day) { day = label; rows.push({ kind: "day", key: `d:${dayOf(at)}`, label }); } };
  // Only the last one the other side has read says so: the ones above it need no words of their own.
  const mine = t.messages.filter((m) => m.mine), last = mine.at(-1), read = mine.filter((m) => statusOf(m, t.room) === "read").at(-1);
  t.messages.forEach((message, i) => {
    under(message.at);
    if (newFrom != null && !marked && !message.mine && message.seq >= newFrom) { marked = true; rows.push({ kind: "new", key: "new" }); }
    const next = t.messages[i + 1];
    const joined = !!next && next.mine === message.mine && dayOf(next.at) === dayOf(message.at) && Date.parse(next.at) - Date.parse(message.at) < TOGETHER;
    // Its own key outlives the send, so the row a send made is the row the server confirmed.
    rows.push({ kind: "message", key: message.key ? `k:${message.key}` : message.id, message, joined, status: message === last || message === read ? statusOf(message, t.room) : null });
  });
  for (const waiting of t.waiting) { under(waiting.at); rows.push({ kind: "waiting", key: `k:${waiting.key}`, waiting }); }
  return rows;
}

/** A quote of a message, for the reply above the field: the server cuts its own the same way. */
export const quoteOf = (m: ChatMessage): ChatQuote => ({ id: m.id, mine: m.mine, body: m.body.slice(0, 120), product: m.product?.name ?? null });

/** «السعر وقت السؤال» beside «السعر الآن», only when they differ or it is gone; otherwise the one price. */
export function priceWords(p: ChatProduct, money: (n: number) => string): { then: string | null; now: string | null; note: string | null } {
  const say = (n: number | null) => (n == null ? null : `${p.from ? "من " : ""}${money(n)}`);
  const then = say(p.price);
  if (!p.now) return { then, now: null, note: null };
  if (p.now.state === "hidden") return { then, now: null, note: "لم يعد معروضاً" };
  const note = p.now.state === "sold_out" ? "نفد حالياً" : null;
  return p.now.price !== p.price ? { then, now: say(p.now.price), note } : { then, now: null, note };
}

/** The server's refusals in words. `her`: the seller's app, which speaks to her in the feminine. */
export function refusalWords(code: string | undefined, her = false): string {
  if (her) switch (code) {
    case "slow_down": return "أرسلتِ رسائل كثيرة خلال دقيقة. انتظري قليلاً ثم أعيدي الإرسال.";
    case "too_long": return "الرسالة أطول من 1000 حرف. اختصريها ثم أرسليها.";
    case "product_gone": return "هذا المنتج غير منشور في معرضك الآن. أزيلي بطاقته ثم أرسلي.";
    case "option_gone": return "هذا الخيار غير منشور في معرضك الآن. اختاري غيره ثم أرسلي.";
    case "store_closed": return "معرضك متوقف الآن، فلا تصل الرسائل إلى زبائنه.";
  }
  switch (code) {
    case "slow_down": return "أُرسلت رسائل كثيرة خلال دقيقة. انتظر قليلاً ثم أعد الإرسال.";
    case "too_long": return "الرسالة أطول من ١٠٠٠ حرف. اختصرها ثم أرسلها.";
    case "product_gone": return "هذا المنتج لم يعد معروضاً. أزل بطاقته ثم أرسل.";
    case "option_gone": return "هذا الخيار لم يعد معروضاً. اختر غيره ثم أرسل.";
    case "store_closed": return "المعرض متوقف مؤقتاً عن استقبال الرسائل.";
    case "not_linked": case "linked_elsewhere": case "unlinked": return "هذه المحادثة لم تعد متاحة لحسابك.";
    case "off": return "المحادثة غير متاحة الآن.";
    default: return "لم تُرسل الرسالة.";
  }
}

// ---- The conversation as a small store: one place that changes it, whoever listens.
export type ThreadStore = ReturnType<typeof createThread>;
export function createThread(call: (attempt: ChatAttempt) => Promise<SendAnswer>, hooks: {
  /** Around his own write, so its echo is not read again (useLiveChannel). */ hold?: () => () => void; expect?: (seq: number) => void;
  /** Keeps what has no answer yet, for a page that is closed or reloaded meanwhile. */ keep?: (waiting: Waiting[]) => void;
} = {}) {
  let now: Thread = emptyThread, life = 0;
  const heard = new Set<() => void>();
  const put = (next: Thread) => {
    if (next === now) return;
    const changed = next.waiting !== now.waiting;
    now = next;
    if (changed) hooks.keep?.(now.waiting);
    heard.forEach((fn) => fn());
  };
  const send = async (attempt: ChatAttempt) => {
    const mine = life, release = hooks.hold?.();
    put(sending(now, attempt));
    try {
      const answer = await call(attempt);
      if (mine !== life) return null;
      if (answer.ok) { if (answer.seq != null) hooks.expect?.(answer.seq); put(sent(now, answer)); }
      else put(stuck(now, attempt.key, "refused", answer.code));
      return answer;
    } catch (error) {
      if (mine === life) put(stuck(now, attempt.key, (error as { refused?: boolean })?.refused ? "refused" : "unsure"));
      return null;
    } finally { release?.(); }
  };
  return {
    get: () => now,
    listen: (fn: () => void) => { heard.add(fn); return () => { heard.delete(fn); }; },
    received: (answer: Parameters<typeof received>[1]) => put(received(now, answer)),
    older: (room: string, answer: { messages: ChatMessage[]; more: boolean }) => put(olderReceived(now, room, answer)),
    read: (seq: number) => put(readUpTo(now, seq)),
    /** What an earlier page sent without an answer: shown as such, sent again only when asked. */
    resume: (waiting: Waiting[]) => put({ ...now, waiting: settle([...waiting.map((w): Waiting => ({ ...w, state: w.state === "refused" ? "refused" : "unsure" })), ...now.waiting], now.messages) }),
    send, retry: (key: string) => { const w = now.waiting.find((x) => x.key === key); return w && w.state !== "sending" ? send({ key: w.key, body: w.body, product: w.product, reply: w.reply, at: w.at }) : Promise.resolve(null); },
    drop: (key: string) => put(dropped(now, key)),
    /** Another person, or none: nothing said here stays, and no answer on its way lands. */
    clear: () => { life += 1; put(emptyThread); },
  };
}
