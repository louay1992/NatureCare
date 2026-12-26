// Her conversation in one store while the store is on this page: one private channel for the whole visit (none per product
// or per seller), one read for each signal, and what she is writing. A guest opens nothing on the server: she writes, and
// signs in before the first send. The account and the store are then looked at again, and her words wait for her own
// press: nothing leaves by itself, and never to a store her account does not follow.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { emptyDraft, isEmptyDraft, type ChatDraft } from "@naturecare/ui/src/chat/ChatComposer";
import { MAX_BODY, createThread, type ThreadStore } from "@naturecare/ui/src/chat/thread";
import type { LiveNetwork, ReadContext, ReadReason, ReadResult } from "@naturecare/ui/src/live/core";
import { createSupabaseTransport, type RealtimeClientLike } from "@naturecare/ui/src/live/supabaseTransport";
import { useLiveChannel } from "@naturecare/ui/src/live/useLiveChannel";
import { newKey, supabase, type StoreLine } from "./account";
import { chatPage, chatRead, chatSend, chatSync, GUEST, keepChat, loadChat } from "./chat";
import type { AccountApi } from "./useAccount";

/** `off`: this store has no conversations now. `guest`: she may write; sending asks her in first. `elsewhere`: her account
 *  follows another store. `reading`: who she is, or what was said, is on its way. */
export type ChatPhase = "off" | "guest" | "reading" | "ready" | "elsewhere" | "failed";

/** The browser's own word on the network (the phone's app has none here: coming back to the front reads again). */
const webNetwork: LiveNetwork | null = typeof window !== "undefined" && typeof window.addEventListener === "function" ? {
  subscribe: (fn) => {
    const on = () => fn(true), off = () => fn(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  },
} : null;
let transport: ReturnType<typeof createSupabaseTransport> | null = null;
const line = () => { const client = supabase(); return client ? transport ??= createSupabaseTransport(client as unknown as RealtimeClientLike) : null; };
const nothing = () => {};

/** What outlives a render and that no render reads: the calls the thread makes and who they are for. */
function box(code: string) {
  let hold: () => () => void = () => nothing, expect: (seq: number) => void = nothing;
  let who = GUEST, draft: ChatDraft = emptyDraft, timer: ReturnType<typeof setTimeout> | undefined, marking: number | null = null;
  const thread: ThreadStore = createThread((attempt) => chatSend(code, attempt), { hold: () => hold(), expect: (seq) => expect(seq), keep: () => write() });
  const write = () => { clearTimeout(timer); const at = who; timer = setTimeout(() => { if (at === who) void keepChat(code, at, { draft, waiting: thread.get().waiting }); }, 250); };
  return {
    thread, live: (h: typeof hold, e: typeof expect) => { hold = h; expect = e; }, held: () => hold(), expected: (seq: number) => expect(seq),
    who: () => who, become: (next: string) => { clearTimeout(timer); who = next; }, draft: (next: ChatDraft) => { draft = next; write(); },
    /** One read mark at a time, the furthest one. */
    mark: (seq: number, send: (seq: number) => Promise<unknown>) => { const waiting = marking != null; marking = Math.max(marking ?? 0, seq); if (waiting) return; setTimeout(() => { const upto = marking!; marking = null; void send(upto).catch(nothing); }, 250); },
  };
}

export function useChat({ code, on, account, open }: { code: string; /** The store takes messages (its own word). */ on: boolean; account: AccountApi; /** The conversation is on screen. */ open: boolean }) {
  const [held] = useState(() => box(code));
  const { thread } = held;
  const now = useSyncExternalStore(thread.listen, thread.get, thread.get);
  const { state } = account;
  const ready = state.phase === "ready" ? state : null;
  const relation = ready?.session.relation;
  const user = on && ready && relation === "linked" ? ready.user : null;
  const [facts, setFacts] = useState<{ user: string; topic: string | null; unread: number; room: string | null; off: boolean; elsewhere: StoreLine | null | { code: string; display_name: string } } | null>(null);
  const [failed, setFailed] = useState(false);
  const mine = facts?.user === user ? facts : null;
  const topic = mine?.topic ?? null;

  // ---- What she is writing: her own place on the device, a guest's kept apart. A guest's words follow her in only when
  // she signed in to send them.
  const [draft, setDraft] = useState<ChatDraft>(emptyDraft);
  const [restored, setRestored] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string>();
  const adopting = useRef(false);
  const latest = useRef({ draft, open, user });
  useEffect(() => { latest.current = { draft, open, user }; });
  const change = useCallback((next: ChatDraft) => { setDraft(next); setRestored(false); held.draft(next); }, [held]);
  const known = state.phase !== "checking";
  const who = ready?.user ?? GUEST;
  useEffect(() => {
    if (!known) return;
    let alive = true;
    const before = held.who(), adopt = adopting.current && before === GUEST && who !== GUEST && !isEmptyDraft(latest.current.draft);
    held.become(who);
    if (adopt) {
      adopting.current = false;
      setRestored(true);
      setLoadedFor(who);
      held.draft(latest.current.draft);
      void keepChat(code, GUEST, { draft: emptyDraft, waiting: [] });
      return;
    }
    if (before !== who && before !== GUEST) thread.clear();
    void loadChat(code, who).then((kept) => {
      if (!alive) return;
      // A question she came with from a product is already in the field.
      if (isEmptyDraft(latest.current.draft) || before !== who) setDraft((d) => (before === who && !isEmptyDraft(d) ? d : before === GUEST && who === GUEST && !isEmptyDraft(d) ? d : kept.draft));
      if (kept.waiting.length) thread.resume(kept.waiting);
      setLoadedFor(who);
    });
    return () => { alive = false; };
  }, [code, known, who, held, thread]);

  // ---- Reading.
  const sync = useCallback(async (_reason: ReadReason, { after }: ReadContext): Promise<ReadResult | void> => {
    if (!user) return;
    const t = thread.get(), room = latest.current.open || t.ready ? t.room?.id ?? null : null;
    let answer = await chatSync(code, after, room, room && t.ready ? t.messages.at(-1)?.seq ?? null : null);
    // The first look at an open conversation: its messages come with its name.
    if (answer.ok && !room && answer.room && latest.current.open) answer = await chatSync(code, null, answer.room.id, null);
    if (latest.current.user !== user) return;
    setFailed(false);
    if (!answer.ok) {
      thread.clear();
      setFacts({ user, topic: null, unread: 0, room: null, off: answer.code === "off", elsewhere: answer.code === "linked_elsewhere" ? answer.current ?? null : null });
      return { live: false };
    }
    if (answer.messages || !answer.room) thread.received({ room: answer.room, messages: answer.messages ?? [], delta: answer.delta, more: answer.more });
    const { topic: line, unread, seq, live, room: about } = answer;
    setFacts({ user, topic: line, unread, room: about?.id ?? null, off: false, elsewhere: null });
    return { seq, topic: line, live };
  }, [user, code, thread]);
  const first = useCallback(() => { void sync("open", { after: null, topic: null }).catch(() => { if (latest.current.user) setFailed(true); }); }, [sync]);
  useEffect(() => {
    if (!user) return;
    first();
    return () => { thread.clear(); setFacts(null); setFailed(false); };
  }, [user, first, thread]);
  const wants = open && !!user && !!mine && !mine.off && !now.ready;
  useEffect(() => { if (wants) first(); }, [wants, first]);

  const channel = useLiveChannel(topic, { transport: user ? line() : null, network: webNetwork, catchUp: sync, ordered: true });
  const { hold, expect } = channel;
  useEffect(() => { held.live(hold, expect); }, [held, hold, expect]);
  // Back in touch: what had no answer is asked about again under its own key, so it lands once or was already there.
  const back = channel.state === "live";
  useEffect(() => {
    const again = () => { for (const w of thread.get().waiting) if (w.state === "unsure" && Date.now() - Date.parse(w.at) < 600_000) void thread.retry(w.key); };
    if (back) again();
    // A short cut may leave the channel as it was.
    return webNetwork?.subscribe((online) => { if (online) setTimeout(again, 600); });
  }, [back, thread]);

  // ---- What she does.
  // An order question has its own field, so it never consumes an unrelated saved draft.
  const sendQuestion = useCallback(async (body: string, reply: ChatDraft["reply"] = null) => {
    const text = body.trim();
    if (!user || latest.current.user !== user || !text || text.length > MAX_BODY || thread.get().room?.can_send === false) return;
    await thread.send({ key: newKey(), body: text, product: null, reply, at: new Date().toISOString() });
  }, [thread, user]);
  const send = useCallback(async () => {
    const { body, product, reply } = latest.current.draft;
    if (isEmptyDraft({ body, product, reply })) return;
    change(emptyDraft);
    await thread.send({ key: newKey(), body: body.trim(), product, reply, at: new Date().toISOString() });
  }, [change, thread]);
  const seen = useCallback((seq: number) => {
    const room = thread.get().room;
    if (!room) return;
    thread.read(seq);
    // Its own echo is expected, nothing more: a reply that came just before it has a lower sequence and is still to be read.
    held.mark(seq, async (upto) => { const release = held.held(); try { const a = await chatRead(room.id, upto); if (a.ok && a.seq != null) held.expected(a.seq); } finally { release(); } });
  }, [held, thread]);
  const older = useCallback(async () => {
    const t = thread.get();
    if (!t.room || !t.messages.length) return;
    const a = await chatPage(t.room.id, t.messages[0].seq);
    if (a.ok) thread.older(t.room.id, a);
  }, [thread]);
  /** «عدّل الرسالة»: a refused message goes back to the field. */
  const drop = useCallback((key: string) => {
    const w = thread.get().waiting.find((x) => x.key === key);
    thread.drop(key);
    if (w?.state === "refused" && isEmptyDraft(latest.current.draft)) change({ body: w.body, product: w.product, reply: w.reply });
  }, [thread, change]);
  /** She signs in to send what is in the field; leaving the conversation instead takes that back. */
  const comingIn = useCallback(() => { adopting.current = true; }, []);
  useEffect(() => { if (!open) adopting.current = false; }, [open]);

  const phase: ChatPhase = !on || state.phase === "off" ? "off" : state.phase === "guest" ? "guest" : state.phase === "checking" ? "reading"
    : state.phase === "failed" ? "failed" : relation === "other" || mine?.elsewhere ? "elsewhere" : relation === "none" ? "guest" : mine?.off ? "off" : failed && !now.ready ? "failed" : now.ready ? "ready" : "reading";
  const elsewhere = relation === "other" ? ready?.session.link ?? null : mine?.elsewhere ?? null;
  const unread = !user ? 0 : now.ready && now.room ? now.room.unread : mine?.unread ?? 0;
  const draftReady = known && loadedFor === who;
  return useMemo(() => ({ phase, draftReady, user, sendQuestion, unread, elsewhere, thread: now, draft, restored, change, send, seen, older, retry: thread.retry, drop, again: first, comingIn, live: channel.state }),
    [phase, draftReady, user, sendQuestion, unread, elsewhere, now, draft, restored, change, send, seen, older, thread, drop, first, comingIn, channel.state]);
}
export type ChatApi = ReturnType<typeof useChat>;
