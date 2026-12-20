import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, Keyboard, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Package, Paperclip, RefreshCw, Send, X } from "lucide-react-native";
import { ChatBubble, ConnectionStrip, PresenceDot, ReadTicks, ScreenTransition, TypingDots } from "@naturecare/ui";
import { useLiveChannel } from "../../../../../packages/naturecare-ui/src/live/useLiveChannel";
import type { ReadReason, ReadContext } from "../../../../../packages/naturecare-ui/src/live/core";
import { createSyncScheduler } from "../../../../../packages/naturecare-ui/src/syncScheduler";
import { ActionPressable } from "../../design/ActionPressable";
import { Button, Field, Txt } from "../../design/kit";
import { formatDate, isolateLtr } from "../../design/format";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { useReducedMotionSetting } from "../../design/motion";
import { rpc, ServerError } from "../api";
import { orderStatusLabel } from "../model";
import { liveNetwork, liveTransport } from "../realtime";
import { TeamBloom } from "../supervisor/TeamMotion";
import { damascusDay } from "./calendar";
import { IconButton, Sheet, rtlRow } from "./controls";
import { noticeTime } from "./noticePresentation";
import {
  CHAT_LIVE, LEASE_MS, chatAttempt, chatRead, connectionNote, mergeChat, missingFunction, pendingRow, presenceKind, presenceRole,
  receivedFrom, type ChatAttempt, type ChatMessage, type ChatOrderRef, type ChatPage, type OrderPanel,
} from "./chatModel";
import { TeamChatOrders } from "./TeamChatOrders";

// A long message may fill the entire viewport without ever showing 40% of its text.
const viewabilityConfig = { minimumViewTime: 450, viewAreaCoveragePercentThreshold: 40 };
type Props = { team?: string; member?: string; thread?: string; close: () => void };
/** One read: older messages (`before`), her send, the delta after a room sequence (`after`, undefined: none sent). */
type Load = { before?: string; send?: ChatAttempt; after?: number | null };
type Outcome = { page?: ChatPage; failed?: "transient" | "final" | "busy" };
const rowKey = (m: ChatMessage) => (m.key ? "k:" + m.key : m.id);

/** No shared room cache, including on an account, team or deep link switch. */
export function TeamChat(props: Props) {
  return <Conversation key={[props.team, props.member, props.thread].join(":")} {...props} />;
}

/** The team chat on Realtime (spec C1.5): the room `team:<room>` while the sheet is open and the app in front; a read on
 *  open, on each signal (one delta read for a burst), on a sequence gap, on resume or reconnect, every 30 s while not
 *  live and a light one every 2 minutes while live. Presence carries the peer's online and typing state under a role
 *  label. An older server without the delta read keeps the 6 s poll (the shared sync scheduler). */
function Conversation({ team, member, thread, close }: Props) {
  const palette = usePalette();
  const corners = useCorners();
  const reduced = useReducedMotionSetting();
  const role = presenceRole(member);
  const peerRole = role === "marketer" ? "supervisor" : "marketer";
  const [draft, setDraft] = useState("");
  const [attached, setAttached] = useState<ChatOrderRef>();
  const [panel, setPanel] = useState<OrderPanel>();
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState<{ attempt: ChatAttempt; at: string }>();
  const [older, setOlder] = useState(false);
  const [paging, setPaging] = useState(false);
  const [page, setPage] = useState<ChatPage>();
  const [failure, setFailure] = useState(false);
  const [legacy, setLegacy] = useState(false);
  // The page's online lease counts only while that page is younger than the server's 45 s lease (review C1-R3).
  const [leaseFresh, setLeaseFresh] = useState(false);
  const list = useRef<FlatList<ChatMessage>>(null);
  const state = useRef({
    thread, active: true, more: true, visit: "", attempt: undefined as ChatAttempt | undefined, legacy: false,
    seen: new Set<string>(), visible: [] as ChatMessage[], panel: false, page: undefined as ChatPage | undefined,
    pending: undefined as Promise<unknown> | undefined, submitting: false, leaving: undefined as Promise<void> | undefined,
  });
  const hooks = useRef<{
    seen(seq: number): void; expect(seq: number): void; hold(): () => void; peerSpoke(key: string): void;
  } | null>(null);

  const load = useCallback(async ({ before, send, after }: Load, wait = true): Promise<Outcome> => {
    const s = state.current;
    if (!wait && s.pending) return { failed: "busy" };
    while (s.pending) await s.pending.catch(() => {});
    if (!s.active || (before && !s.more)) return { failed: "busy" };
    const seen = [...s.seen].slice(0, 50);
    // A server before the delta read does not know p_after (PGRST202): it is asked once more without it, then polled.
    for (;;) {
      const args: Record<string, unknown> = {
        p_team: team ?? null, p_member: member ?? null, p_thread: s.thread ?? null, p_visit: s.visit,
        p_seen: seen, p_before: before ?? null, p_body: send?.body ?? null, p_key: send?.key ?? null,
        p_order: send?.order ?? null, p_receipts: s.visible.filter(m => m.mine && !m.read).map(m => m.id).slice(0, 50),
      };
      if (!s.legacy) args.p_after = before ? null : after ?? null;
      // Her own write: its echo may beat this answer, so the room's signal reads wait for it (C1-R9).
      const release = send || seen.length ? hooks.current?.hold() : undefined;
      const call = rpc<ChatPage>("team_chat", args);
      s.pending = call;
      try {
        const result = await call;
        if (!s.active) return { failed: "busy" };
        seen.forEach(id => s.seen.delete(id));
        s.thread = result.thread;
        const merged = mergeChat(s.page, result, before);
        if (before || merged.reset) s.more = result.messages.length === 50;
        if (receivedFrom(s.page, merged.page)) hooks.current?.peerSpoke(peerRole);
        setOlder(s.more);
        s.page = merged.page;
        setPage(merged.page);
        setLeaseFresh(true);
        setProblem("");
        if (typeof result.seq === "number") {
          // Her own send or read mark comes back as a signal with this sequence: it is not read again (R11).
          if (send || seen.length) hooks.current?.expect(result.seq);
          if (!before) hooks.current?.seen(result.seq);
        }
        return { page: merged.page };
      } catch (e) {
        if (!s.active) return { failed: "busy" };
        if (!s.legacy && missingFunction(e)) {
          s.legacy = true;
          setLegacy(true);
          continue;
        }
        if (e instanceof ServerError && !e.connection &&
            (!send || !e.definitive || e.message.includes("المحادثة غير متاحة"))) {
          setPage(undefined);
          s.page = undefined;
          s.seen.clear();
          s.visible = [];
          s.panel = false;
          setPanel(undefined);
          setAttached(undefined);
          setProblem(e.message);
          return { failed: "final" };
        }
        setProblem(e instanceof Error ? e.message : "تعذّر تحديث المحادثة.");
        return { failed: "transient" };
      } finally {
        release?.();
        if (s.pending === call) s.pending = undefined;
      }
    }
  }, [team, member, peerRole]);

  const catchUp = useCallback(async (reason: ReadReason, context: ReadContext) => {
    const s = state.current;
    // The room starts on the topic of the page just read: that page is its first read.
    if (reason === "open" && s.page) return chatRead(s.page);
    const outcome = await load({ after: context.after });
    if (outcome.page) return chatRead(outcome.page);
    // A failed read is tried again by the room within 30 s; a closed room has no topic left.
    if (outcome.failed === "transient") throw new Error("team chat read failed");
    return undefined;
  }, [load]);

  const topic = !legacy && page?.topic ? page.topic : null;
  const live = useLiveChannel(topic, {
    transport: liveTransport,
    network: liveNetwork,
    catchUp,
    presence: { key: role },
    fallbackMs: CHAT_LIVE.fallbackMs,
    safetyMs: CHAT_LIVE.safetyMs,
  });
  const { refresh } = live;
  // The reads above run before the room exists in this render; they reach it through this ref, set after render.
  useEffect(() => {
    hooks.current = {
      seen: seq => live.seen(seq),
      expect: seq => live.expect(seq),
      hold: () => live.hold(),
      peerSpoke: key => live.peerSpoke(key),
    };
  }, [live]);

  const visible = useCallback(({ viewableItems }: { viewableItems: { item: ChatMessage }[] }) => {
    const s = state.current;
    s.visible = viewableItems.map(v => v.item).filter(m => !m.pending);
    let fresh = false;
    if (s.active && !s.panel) for (const item of s.visible) if (!item.mine && !item.read && !s.seen.has(item.id)) {
      s.seen.add(item.id);
      fresh = true;
    }
    // The read mark goes with the next read; while live there is no poll, so ask for one (coalesced by the room).
    if (fresh) refresh();
  }, [refresh]);

  // Her presence lease (45 s on the server) ends once the room pauses, 15 s after the app went to the background.
  const leave = useCallback(() => {
    const s = state.current;
    const end = (room?: string) => {
      if (room) void rpc("team_chat_leave", { p_thread: room, p_visit: s.visit }).catch(() => {});
    };
    if (s.pending) void s.pending.then(() => end(s.thread), () => end(s.thread));
    else end(s.thread);
  }, []);

  useEffect(() => {
    const s = state.current;
    s.active = true;
    s.visit = randomUUID();
    void load({ after: null });
    return () => {
      leave();
      s.active = false;
    };
  }, [load, leave]);

  useEffect(() => {
    if (live.state === "paused") leave();
  }, [live.state, leave]);

  // Nothing read yet (the first read failed): try again on her return to the app.
  useEffect(() => {
    if (legacy) return undefined;
    const sub = AppState.addEventListener("change", status => {
      if (status === "active" && !state.current.page) void load({ after: null });
    });
    return () => sub.remove();
  }, [legacy, load]);

  // A server before the delta read: the 6 s poll of the old sheet, on the shared scheduler, only in the foreground.
  useEffect(() => {
    if (!legacy) return undefined;
    const cycle = createSyncScheduler({
      base: CHAT_LIVE.legacyMs, max: CHAT_LIVE.legacyMs, jitter: 0, hidden: AppState.currentState === "background",
      run: async () => {
        if (!state.current.page) return true;
        const outcome = await load({}, false);
        return outcome.failed !== "transient";
      },
    });
    cycle.start();
    const sub = AppState.addEventListener("change", status => {
      if (status === "active") { cycle.show(); void load({}); } else { cycle.hide(); leave(); }
    });
    return () => { cycle.stop(); sub.remove(); };
  }, [legacy, load, leave]);

  useEffect(() => {
    if (!page) return undefined;
    const timer = setTimeout(() => setLeaseFresh(false), LEASE_MS);
    return () => clearTimeout(timer);
  }, [page]);

  const open = (next?: OrderPanel) => {
    Keyboard.dismiss();
    state.current.panel = !!next;
    state.current.visible = [];
    setPanel(next);
  };
  const submit = async () => {
    const s = state.current;
    if (s.submitting || !s.thread) return;
    const typed = draft, order = attached;
    const attempt = chatAttempt(s.attempt, typed, order, randomUUID);
    if (!attempt) return;
    s.attempt = attempt;
    s.submitting = true;
    live.typing(false);
    // The bubble shows at once (WhatsApp-like) and becomes the message when the page holds its client key.
    setSending({ attempt, at: new Date().toISOString() });
    setDraft("");
    setAttached(undefined);
    setFailure(false);
    list.current?.scrollToOffset({ offset: 0, animated: !reduced });
    const outcome = await load({ send: attempt, after: s.page?.seq ?? null });
    if (outcome.page) s.attempt = undefined;
    else {
      // Not confirmed: the words go back to the composer; the same words and order retry under the same key.
      setDraft(current => current || typed);
      setAttached(current => current ?? order);
      setFailure(true);
    }
    s.submitting = false;
    setSending(undefined);
  };
  const pending = sending ? pendingRow(sending.attempt, page, sending.at) : undefined;
  const rows = page ? (pending ? [pending, ...page.messages] : page.messages) : [];
  const busy = !!sending;
  const title = panel?.mode === "find" ? "إرفاق طلب" : panel ? "طلب المحادثة" : page?.name || "محادثة الفريق";
  const presence = page ? presenceKind({ problem: !!problem, page, peers: live.peers, live: live.state === "live", leaseFresh }) : "unknown";
  return <Sheet title={title} expanded selfScrolling onClose={close} busy={busy} focusKey={panel?.mode ?? "room"}
    holdClose={via => {
      if (panel && via === "back") { open(); return true; }
      return false;
    }}
    footer={panel ? undefined : <View style={{ gap: space.xs }}>
      {(!!problem || failure) && <ScreenTransition kind="fade" fill={false}>
        <View style={[rtlRow, { gap: space.sm, backgroundColor: palette.warningSoft,
          borderRadius: corners.md, paddingHorizontal: space.sm, minHeight: 48 }]}>
          <Txt kind="small" tone="warning" accessibilityLiveRegion="polite" selectable style={{ flex: 1 }}>
            {problem || "لم يتأكد الإرسال. اضغطي إرسال للمحاولة مجدداً."}
          </Txt>
          <IconButton label="تحديث المحادثة" icon={RefreshCw} disabled={busy} onPress={() => void load({ after: page ? state.current.page?.seq ?? null : null })} />
        </View>
      </ScreenTransition>}
      {page && attached && <ScreenTransition kind="expand" fill={false}>
        <View style={[rtlRow, { gap: space.sm, backgroundColor: palette.brandSoft, borderRadius: corners.md, paddingHorizontal: space.sm }]}>
          <Package color={palette.brand} size={19} aria-hidden />
          <Txt kind="small" tone="brand" numberOfLines={2} style={{ flex: 1 }}>
            طلب {isolateLtr("#" + attached.no)} · {attached.customer}
          </Txt>
          <IconButton icon={X} label="إزالة الطلب المرفق" disabled={busy} onPress={() => setAttached(undefined)} />
        </View>
      </ScreenTransition>}
      {!!page && <View style={[rtlRow, { gap: space.xs }]}>
        <IconButton icon={Paperclip} label="إرفاق طلب" disabled={busy} onPress={() => open({ mode: "find" })} />
        <View style={{ flex: 1 }}>
          <Field label="رسالتكِ" hideLabel placeholder={attached ? "تعليق اختياري…" : "اكتبي رسالة…"}
            maxLength={1000} value={draft} onChangeText={value => {
              setDraft(value); setFailure(false);
              // Two Presence events per burst: on at the first keystroke, off after 5 s, on send or blur (N3).
              live.typing(!!value.trim());
            }} onBlur={() => live.typing(false)} testID="team-chat-body" />
        </View>
        <Button small title="إرسال" icon={Send} onPress={() => void submit()} disabled={busy || (!draft.trim() && !attached)}
          loading={busy} loadingIcon={<TeamBloom size={20} />} testID="team-chat-send" />
      </View>}
    </View>}>
    {panel && page ? <TeamChatOrders panel={panel} thread={page.thread} team={team} member={member}
      back={() => open()} attach={order => { setAttached(order); open(); }} /> : <>
      {page && <View style={[rtlRow, { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs, minHeight: 32 }]}>
        <PresenceDot state={presence === "unknown" ? "unknown" : presence === "online" || presence === "typing" ? "online" : "away"} />
        <View style={{ flex: 1 }} testID="chat-presence">
          {presence === "typing" ? <TypingDots /> :
            <Txt tone={presence === "online" ? "brand" : "soft"} kind="caption" accessibilityLiveRegion="polite">
              {presence === "unknown" ? "حالة الاتصال غير متاحة" : presence === "online" ? "متصلة الآن في المحادثة" :
                presence === "seen" && page.lastSeen ? "غير متصلة هنا · آخر ظهور " + formatDate(page.lastSeen) : "غير متصلة بالمحادثة"}
            </Txt>}
        </View>
      </View>}
      <ConnectionStrip note={page && !problem ? connectionNote(live.state) : null} />
      <FlatList ref={list} data={rows} inverted={!!rows.length} keyExtractor={rowKey}
        keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ padding: space.md }}
        onViewableItemsChanged={visible} viewabilityConfig={viewabilityConfig}
        ListEmptyComponent={<View style={{ gap: space.md, alignItems: "center", paddingVertical: space.xl }}>
          {!problem && !page && <TeamBloom size={46} />}
          <Txt tone="soft">{page ? "ابدئي برسالة أو أرفقي طلباً من زر المشبك." : problem ? "المحادثة غير متاحة حالياً." : "جارٍ فتح المحادثة…"}</Txt>
        </View>}
        ListFooterComponent={older && rows.length ? <Button title="رسائل أقدم" variant="ghost" loading={paging}
          onPress={() => { setPaging(true); void load({ before: rows[rows.length - 1].id }).finally(() => setPaging(false)); }} /> : undefined}
        renderItem={({ item, index }) => {
          const previous = rows[index + 1], next = rows[index - 1];
          const day = damascusDay(new Date(item.at));
          const first = !previous || day !== damascusDay(new Date(previous.at));
          const grouped = !!next && next.mine === item.mine && day === damascusDay(new Date(next.at));
          return <View>
            {first && <Txt kind="caption" tone="soft" style={{ textAlign: "center", marginVertical: space.md }}>{day}</Txt>}
            <ChatBubble mine={item.mine} body={item.body} grouped={grouped} arrive={index === 0} pending={item.pending}
              header={item.order ? <OrderLink order={item.order} onPress={id => open({ mode: "detail", id })} /> : undefined}
              footer={<>
                <Txt kind="caption" tone={item.mine ? "onBrand" : "soft"}>{noticeTime(item.at)}</Txt>
                {item.mine && <ReadTicks state={item.pending ? "sending" : item.read ? "read" : "sent"} color={palette.onBrand}
                  label={item.readAt ? "قُرئت " + formatDate(item.readAt) : undefined} />}
              </>} />
          </View>;
        }} />
    </>}
  </Sheet>;
}

function OrderLink({ order, onPress }: { order: ChatOrderRef; onPress: (id: string) => void }) {
  const c = usePalette();
  const corners = useCorners();
  return <ActionPressable accessibilityRole="button"
    accessibilityLabel={`تفاصيل الطلب رقم ${order.no} · ${order.customer} · ${orderStatusLabel(order.status)}`}
    onPress={() => onPress(order.id)} testID={"chat-order-" + order.no}
    style={({ pressed }) => [rtlRow, { minHeight: 48, gap: space.sm, borderRadius: corners.md,
      padding: space.sm, backgroundColor: pressed ? c.brandSoft : c.surface }]}>
    <Package size={18} color={c.brand} aria-hidden />
    <View style={{ flexShrink: 1 }}>
      <Txt tone="brand" kind="small" style={{ fontFamily: font.bold }}>طلب {isolateLtr("#" + order.no)} · {orderStatusLabel(order.status)}</Txt>
      <Txt tone="soft" kind="caption">{order.customer}</Txt>
    </View>
  </ActionPressable>;
}
