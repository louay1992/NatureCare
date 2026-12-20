export type ChatOrderRef = { id: string; no: number; status: string; customer: string };
export type ChatOrder = ChatOrderRef & {
  at: string; items: { name: string; qty: number; returned: number }[];
};
export type ChatMessage = {
  id: string; at: string; body: string; mine: boolean; read: boolean;
  readAt?: string | null; order?: ChatOrderRef | null;
  /** The room sequence of the message and its own client key (on her own messages only), from 20261220100100. */
  seq?: number; key?: string | null;
  /** A send still in flight, shown until the page holds its client key. */
  pending?: boolean;
};
/** The per-family Realtime switch every read returns (20261220100100). */
export type LiveFamilies = { team: boolean; chat: boolean; group: boolean; seller: boolean };
export type ChatPage = {
  thread: string; name: string; online: boolean; lastSeen?: string | null;
  messages: ChatMessage[]; receipts?: Record<string, string> | null;
  /** The room sequence, the room's Realtime topic, whether `messages` is only what changed after p_after, the switch. */
  seq?: number; topic?: string; delta?: boolean; live?: LiveFamilies;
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
  // A delta read (p_after) holds only what changed: new messages, and older ones whose read mark moved.
  if (data.delta && !before && previous && previous.thread === data.thread) {
    const fresh = new Map(data.messages.map(m => [m.id, m]));
    const known = new Set(previous.messages.map(m => m.id));
    const kept = previous.messages.map(m => fresh.get(m.id) ?? m);
    const added = data.messages.filter(m => !known.has(m.id));
    const messages = [...added, ...kept].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    return { page: { ...data, messages }, reset: false };
  }
  const fresh = new Set(data.messages.map(m => m.id));
  const reset = !previous || previous.thread !== data.thread || (!before && !fresh.has(previous.messages[0]?.id));
  const retained = reset ? [] : previous.messages.filter(m => !fresh.has(m.id)).map(m => {
    const readAt = m.mine && !m.read && data.receipts?.[m.id];
    return readAt ? { ...m, read: true, readAt } : m;
  });
  const messages = before ? [...retained, ...data.messages] : [...data.messages, ...retained];
  return { page: { ...data, messages }, reset };
}

/** The room's timings (spec C1.1, rev 4 N7): a read every 30 s while not live, a light safety read every 2 minutes while
 *  live, and the old 6 s poll only against a server without the delta read. */
export const CHAT_LIVE = { fallbackMs: 30_000, safetyMs: 120_000, legacyMs: 6_000 } as const;

/** Her send in flight as a bubble, until the page holds a message with its client key (R11). */
export function pendingRow(attempt: ChatAttempt | undefined, page: ChatPage | undefined, at: string): ChatMessage | undefined {
  if (!attempt || page?.messages.some(m => m.key === attempt.key)) return undefined;
  return { id: "pending:" + attempt.key, at, body: attempt.body, mine: true, read: false, pending: true, key: attempt.key };
}

/** What a read tells the room: the sequence applied, the topic the room lives on, the team switch; an older server
 *  (no sequence, no topic) polls. */
export function chatRead(page: ChatPage): { seq?: number; topic?: string; live?: boolean; legacy?: boolean } {
  if (typeof page.seq !== "number" || !page.topic) return { legacy: true };
  return { seq: page.seq, topic: page.topic, live: page.live?.team !== false };
}

/** PostgREST's answer for a call whose arguments no function takes: a server before the delta read (p_after). */
export function missingFunction(error: unknown): boolean {
  const e = error as { code?: unknown; status?: unknown } | null;
  return !!e && (e.code === "PGRST202" || e.status === 404);
}

/** The Presence key: a role label, never an account id (S10). The supervisor opens a member's chat with her id. */
export const presenceRole = (member: string | undefined) => (member ? "supervisor" : "marketer");

/** The server's online lease (20261220100100): a peer is online while her last read or leave is younger than this. */
export const LEASE_MS = 45_000;

type PeerState = { key: string; online: boolean; typing: boolean };
/** The peer's line: typing, online, last seen, or away (review C1-R3). While the room is live, Presence alone says
 *  online: the page's lease may be two minutes old there (reads run only on signals and the 2 minute safety read), and a
 *  peer who closed the sheet leaves Presence at once. While not live (fallback, legacy), the lease of a page younger
 *  than 45 s stands in. An older app that never joins Presence shows as last seen to a live viewer (accepted). */
export function presenceKind({ problem, page, peers, live = false, leaseFresh = true }: {
  problem: boolean; page: ChatPage; peers: PeerState[]; live?: boolean; leaseFresh?: boolean;
}) {
  if (problem) return "unknown" as const;
  if (peers.some(p => p.typing)) return "typing" as const;
  if (peers.some(p => p.online) || (!live && leaseFresh && page.online)) return "online" as const;
  return page.lastSeen ? "seen" as const : "away" as const;
}

/** A page brought a message from the peer that was not there before: her typing dots go at once. */
export function receivedFrom(previous: ChatPage | undefined, next: ChatPage): boolean {
  if (!previous) return false;
  const known = new Set(previous.messages.map(m => m.id));
  return next.messages.some(m => !m.mine && !known.has(m.id));
}

/** The strip under the header while the room is not live; nothing while live, joining, or polling an older server. */
export function connectionNote(state: string): string | null {
  if (state === "fallback") return "اتصال بطيء — نحدّث كل ٣٠ ثانية";
  if (state === "paused") return "لا يوجد اتصال — نحدّث فور عودته";
  return null;
}
