// Her customers' conversations while the app is open: one private channel for the whole inbox (none for each customer) and
// one read for each signal, for the list, its badge and the conversation on screen together. A server without the chat, or
// one where it is switched off, leaves no trace of it in the app.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createThread, type ThreadStore } from "@naturecare/ui/src/chat/thread";
import type { ReadContext, ReadReason, ReadResult } from "../../../../../packages/naturecare-ui/src/live/core";
import { useLiveChannel } from "../../../../../packages/naturecare-ui/src/live/useLiveChannel";
import { ServerError } from "../api";
import { liveNetwork, liveTransport } from "../realtime";
import { missingFunction } from "../storefront/chatModel";
import { chatInbox, chatRead, chatRoom, chatSend } from "./api";
import { mergeInbox, olderInbox, readInbox, type Inbox } from "./inbox";

export type ChatsPhase = "off" | "reading" | "ready" | "failed";
type Talk = { thread: ThreadStore; mark: number | null };

export function useCustomerChats(owner: string, enabled: boolean) {
  const [state, setState] = useState<{ owner: string; phase: ChatsPhase; inbox: Inbox | null; topic: string | null; at: number }>({ owner: "", phase: "off", inbox: null, topic: null, at: 0 });
  const mine = state.owner === owner && enabled ? state : null;
  const box = useRef({ owner: "", talks: new Map<string, Talk>(), shown: null as string | null, hold: (() => () => {}) as () => () => void, expect: (() => {}) as (seq: number) => void });
  useEffect(() => { const b = box.current; b.owner = enabled ? owner : ""; return () => { b.owner = ""; for (const t of b.talks.values()) t.thread.clear(); b.talks.clear(); b.shown = null; }; }, [owner, enabled]);

  /** The conversation kept while the app is open, so coming back to it is at once. */
  const talk = useCallback((room: string): ThreadStore => {
    const b = box.current;
    let t = b.talks.get(room);
    if (!t) { t = { thread: createThread((attempt) => chatSend(room, attempt), { hold: () => b.hold(), expect: (seq) => b.expect(seq) }), mark: null }; b.talks.set(room, t); }
    return t.thread;
  }, []);
  const readRoom = useCallback(async (room: string) => {
    const thread = talk(room), held = thread.get();
    const answer = await chatRoom(room, { after: held.ready ? held.messages.at(-1)?.seq ?? null : null });
    if (answer.ok) thread.received(answer);
    return answer.ok;
  }, [talk]);

  const catchUp = useCallback(async (_reason: ReadReason, { after }: ReadContext): Promise<ReadResult | void> => {
    if (!enabled || !owner) return undefined;
    const answer = await chatInbox({ after });
    if (box.current.owner !== owner) return undefined;
    if (!answer.ok) { setState({ owner, phase: "off", inbox: null, topic: null, at: Date.now() }); return { live: false }; }
    setState((s) => ({ owner, phase: "ready", inbox: mergeInbox(s.owner === owner ? s.inbox : null, answer), topic: answer.topic, at: Date.now() }));
    const { shown } = box.current;
    // The conversation on screen: her customer's words and her read mark, when it is among what changed.
    if (shown && (!answer.delta || answer.rooms.some((r) => r.id === shown))) await readRoom(shown);
    return { seq: answer.seq, topic: answer.topic, live: answer.live };
  }, [owner, enabled, readRoom]);
  const again = useCallback(() => {
    void catchUp("open", { after: null, topic: null }).catch((error) => {
      if (box.current.owner !== owner) return;
      // No store of hers, or a server before the chat: nothing to show and nothing to say.
      const none = missingFunction(error) || (error instanceof ServerError && !error.connection);
      setState((s) => (s.owner === owner && s.inbox ? s : { owner, phase: none ? "off" : "failed", inbox: null, topic: null, at: Date.now() }));
    });
  }, [catchUp, owner]);
  useEffect(() => {
    if (!enabled || !owner) return undefined;
    const soon = setTimeout(again, 0);
    return () => clearTimeout(soon);
  }, [enabled, owner, again]);

  const channel = useLiveChannel(mine?.topic ?? null, { transport: liveTransport, network: liveNetwork, catchUp, ordered: true });
  const { hold, expect, refresh } = channel;
  useEffect(() => { Object.assign(box.current, { hold, expect }); }, [hold, expect]);
  const back = channel.state === "live";
  useEffect(() => {
    const retry = () => { for (const { thread } of box.current.talks.values()) for (const w of thread.get().waiting) if (w.state === "unsure") void thread.retry(w.key); };
    if (back) retry();
    // A short cut may leave the channel as it was.
    return liveNetwork.subscribe((online) => { if (online) setTimeout(retry, 600); });
  }, [back]);

  const show = useCallback((room: string | null) => { box.current.shown = room; return room ? readRoom(room) : Promise.resolve(true); }, [readRoom]);
  const older = useCallback(async (room: string) => {
    const thread = talk(room), first = thread.get().messages[0]?.seq;
    if (first == null) return;
    const answer = await chatRoom(room, { before: first });
    if (answer.ok) thread.older(room, { messages: answer.messages, more: !!answer.more });
  }, [talk]);
  const read = useCallback((room: string, seq: number) => {
    const b = box.current, thread = talk(room), t = b.talks.get(room)!;
    thread.read(seq);
    if (!thread.get().room?.unread) setState((s) => (s.inbox ? { ...s, inbox: readInbox(s.inbox, room) } : s));
    const waiting = t.mark != null;
    t.mark = Math.max(t.mark ?? 0, seq);
    if (waiting) return;
    setTimeout(() => {
      const upto = t.mark!, release = b.hold();
      t.mark = null;
      void chatRead(room, upto).then((a) => { if (a.ok && a.seq != null) b.expect(a.seq); }, () => undefined).finally(release);
    }, 250);
  }, [talk]);
  const more = useCallback(async () => {
    const last = mine?.inbox?.rooms.at(-1)?.at;
    if (!last) return;
    const answer = await chatInbox({ before: last });
    if (answer.ok) setState((s) => (s.owner === owner && s.inbox ? { ...s, inbox: olderInbox(s.inbox, answer) } : s));
  }, [mine?.inbox, owner]);

  const phase: ChatsPhase = !enabled || !owner ? "off" : mine?.phase ?? "reading";
  const inbox = mine?.inbox ?? null, at = mine?.at ?? 0, live = channel.state;
  return useMemo(() => ({ phase, inbox, unread: inbox?.unread ?? 0, live, at, talk, show, older, read, more, again, refresh }),
    [phase, inbox, live, at, talk, show, older, read, more, again, refresh]);
}
export type CustomerChats = ReturnType<typeof useCustomerChats>;
