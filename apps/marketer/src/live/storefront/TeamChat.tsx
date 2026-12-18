import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, Keyboard, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Check, CheckCheck, Package, Paperclip, RefreshCw, Send, X } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { Button, Field, Txt } from "../../design/kit";
import { formatDate, isolateLtr } from "../../design/format";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { useReducedMotionSetting } from "../../design/motion";
import { rpc, ServerError } from "../api";
import { orderStatusLabel } from "../model";
import { TeamBloom } from "../supervisor/TeamMotion";
import { damascusDay } from "./calendar";
import { IconButton, Sheet, rtlRow } from "./controls";
import { noticeTime } from "./noticePresentation";
import { chatAttempt, mergeChat, type ChatAttempt, type ChatMessage, type ChatOrderRef, type ChatPage, type OrderPanel } from "./chatModel";
import { TeamChatOrders } from "./TeamChatOrders";

// A long message may fill the entire viewport without ever showing 40% of its text.
const viewabilityConfig = { minimumViewTime: 450, viewAreaCoveragePercentThreshold: 40 };
type Props = { team?: string; member?: string; thread?: string; close: () => void };

/** No shared room cache, including on an account, team or deep link switch. */
export function TeamChat(props: Props) {
  return <Conversation key={[props.team, props.member, props.thread].join(":")} {...props} />;
}

function Conversation({ team, member, thread, close }: Props) {
  const palette = usePalette();
  const corners = useCorners();
  const reduced = useReducedMotionSetting();
  const [draft, setDraft] = useState("");
  const [attached, setAttached] = useState<ChatOrderRef>();
  const [panel, setPanel] = useState<OrderPanel>();
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const [older, setOlder] = useState(false);
  const [paging, setPaging] = useState(false);
  const [page, setPage] = useState<ChatPage>();
  const [failure, setFailure] = useState(false);
  const list = useRef<FlatList<ChatMessage>>(null);
  const state = useRef({
    thread, active: false, more: true, visit: "", attempt: undefined as ChatAttempt | undefined,
    seen: new Set<string>(), visible: [] as ChatMessage[], panel: false, page: undefined as ChatPage | undefined,
    pending: undefined as Promise<ChatPage> | undefined, submitting: false,
  });
  const visible = useCallback(({ viewableItems }: { viewableItems: { item: ChatMessage }[] }) => {
    const s = state.current;
    s.visible = viewableItems.map(v => v.item);
    if (s.active && !s.panel) for (const item of s.visible) if (!item.mine && !item.read) s.seen.add(item.id);
  }, []);

  const sync = useCallback(async (before?: string, send?: ChatAttempt) => {
    const s = state.current;
    const visit = s.visit;
    if ((send || before) && s.pending) await s.pending.catch(() => {});
    if (!s.active || visit !== s.visit || s.pending || (before && !s.more)) return false;
    const seen = [...s.seen].slice(0, 50);
    try {
      s.pending = rpc<ChatPage>("team_chat", {
        p_team: team ?? null, p_member: member ?? null, p_thread: s.thread ?? null, p_visit: visit,
        p_seen: seen, p_before: before ?? null, p_body: send?.body ?? null, p_key: send?.key ?? null,
        p_order: send?.order ?? null, p_receipts: s.visible.filter(m => m.mine && !m.read).map(m => m.id).slice(0, 50),
      });
      const result = await s.pending;
      if (!s.active || s.visit !== visit) return false;
      seen.forEach(id => s.seen.delete(id));
      s.thread = result.thread;
      const merged = mergeChat(s.page, result, before);
      if (before || merged.reset) s.more = result.messages.length === 50;
      setOlder(s.more);
      s.page = merged.page;
      setPage(merged.page);
      setProblem("");
      return true;
    } catch (e) {
      if (!s.active || s.visit !== visit) return false;
      if (e instanceof ServerError && !e.connection &&
          (!send || !e.definitive || e.message.includes("المحادثة غير متاحة"))) {
        setPage(undefined);
        s.page = undefined;
        s.seen.clear();
        s.visible = [];
        s.panel = false;
        setPanel(undefined);
        setAttached(undefined);
      }
      setProblem(e instanceof Error ? e.message : "تعذّر تحديث المحادثة.");
      return false;
    } finally {
      s.pending = undefined;
    }
  }, [team, member]);

  useEffect(() => {
    const s = state.current;
    const activate = () => {
      if (s.active) return;
      s.active = true;
      s.visit = randomUUID();
      if (s.pending) void s.pending.catch(() => {}).then(() => sync());
      else void sync();
    };
    const leave = () => {
      if (!s.active) return;
      s.active = false;
      const visit = s.visit;
      const end = (room?: string) => {
        if (room) void rpc("team_chat_leave", { p_thread: room, p_visit: visit }).catch(() => {});
      };
      if (s.pending) void s.pending.then(r => end(r.thread), () => end(s.thread));
      else end(s.thread);
    };
    if (!AppState.currentState || AppState.currentState === "active") activate();
    const listener = AppState.addEventListener("change", status => {
      if (status === "active") activate();
      else leave();
    });
    const timer = setInterval(() => { if (s.active && s.page) void sync(); }, 6000);
    return () => { leave(); clearInterval(timer); listener.remove(); };
  }, [sync]);

  const open = (next?: OrderPanel) => {
    Keyboard.dismiss();
    state.current.panel = !!next;
    state.current.visible = [];
    setPanel(next);
  };
  const submit = async () => {
    const s = state.current;
    if (s.submitting || !s.thread) return;
    const attempt = chatAttempt(s.attempt, draft, attached, randomUUID);
    if (!attempt) return;
    s.attempt = attempt;
    s.submitting = true;
    setSending(true);
    setFailure(false);
    if (await sync(undefined, attempt)) {
      s.attempt = undefined;
      setDraft("");
      setAttached(undefined);
      list.current?.scrollToOffset({ offset: 0, animated: !reduced });
    } else setFailure(true);
    s.submitting = false;
    setSending(false);
  };
  const rows = page?.messages ?? [];
  const title = panel?.mode === "find" ? "إرفاق طلب" : panel ? "طلب المحادثة" : page?.name || "محادثة الفريق";
  return <Sheet title={title} expanded selfScrolling onClose={close} busy={sending} focusKey={panel?.mode ?? "room"}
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
          <IconButton label="تحديث المحادثة" icon={RefreshCw} disabled={sending} onPress={() => void sync()} />
        </View>
      </ScreenTransition>}
      {page && attached && <ScreenTransition kind="expand" fill={false}>
        <View style={[rtlRow, { gap: space.sm, backgroundColor: palette.brandSoft, borderRadius: corners.md, paddingHorizontal: space.sm }]}>
          <Package color={palette.brand} size={19} aria-hidden />
          <Txt kind="small" tone="brand" numberOfLines={2} style={{ flex: 1 }}>
            طلب {isolateLtr("#" + attached.no)} · {attached.customer}
          </Txt>
          <IconButton icon={X} label="إزالة الطلب المرفق" disabled={sending} onPress={() => setAttached(undefined)} />
        </View>
      </ScreenTransition>}
      {!!page && <View style={[rtlRow, { gap: space.xs }]}>
        <IconButton icon={Paperclip} label="إرفاق طلب" disabled={sending} onPress={() => open({ mode: "find" })} />
        <View style={{ flex: 1 }}>
          <Field label="رسالتكِ" hideLabel placeholder={attached ? "تعليق اختياري…" : "اكتبي رسالة…"}
            maxLength={1000} value={draft} editable={!sending} onChangeText={value => {
              setDraft(value); setFailure(false);
            }} testID="team-chat-body" />
        </View>
        <Button small title="إرسال" icon={Send} onPress={() => void submit()} disabled={!draft.trim() && !attached}
          loading={sending} loadingIcon={<TeamBloom size={20} />} testID="team-chat-send" />
      </View>}
    </View>}>
    {panel && page ? <TeamChatOrders panel={panel} thread={page.thread} team={team} member={member}
      back={() => open()} attach={order => { setAttached(order); open(); }} /> : <>
      {page && <View style={[rtlRow, { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs }]}>
        <ScreenTransition kind="pop" transitionKey={problem ? "unknown" : page.online ? "online" : "away"} fill={false}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: !problem && page.online ? palette.success : palette.inkFaint }} />
        </ScreenTransition>
        <Txt tone={!problem && page.online ? "brand" : "soft"} kind="caption" testID="chat-presence" style={{ flex: 1 }}>
          {problem ? "حالة الاتصال غير متاحة" : page.online ? "متصلة الآن في المحادثة" :
            page.lastSeen ? "غير متصلة هنا · آخر ظهور " + formatDate(page.lastSeen) : "غير متصلة بالمحادثة"}
        </Txt>
      </View>}
      <FlatList ref={list} data={rows} inverted={!!rows.length} keyExtractor={item => item.id}
        keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ padding: space.md }}
        onViewableItemsChanged={visible} viewabilityConfig={viewabilityConfig}
        ListEmptyComponent={<View style={{ gap: space.md, alignItems: "center", paddingVertical: space.xl }}>
          {!problem && !page && <TeamBloom size={46} />}
          <Txt tone="soft">{page ? "ابدئي برسالة أو أرفقي طلباً من زر المشبك." : problem ? "المحادثة غير متاحة حالياً." : "جارٍ فتح المحادثة…"}</Txt>
        </View>}
        ListFooterComponent={older && rows.length ? <Button title="رسائل أقدم" variant="ghost" loading={paging}
          onPress={() => { setPaging(true); void sync(rows[rows.length - 1].id).finally(() => setPaging(false)); }} /> : undefined}
        renderItem={({ item, index }) => {
          const previous = rows[index + 1], next = rows[index - 1];
          const day = damascusDay(new Date(item.at));
          const first = !previous || day !== damascusDay(new Date(previous.at));
          const grouped = next && next.mine === item.mine && day === damascusDay(new Date(next.at));
          return <View>
            {first && <Txt kind="caption" tone="soft" style={{ textAlign: "center", marginVertical: space.md }}>{day}</Txt>}
            <ScreenTransition fill={false} kind="expand" initial={!reduced && index === 0} style={{
              alignSelf: item.mine ? "flex-end" : "flex-start", maxWidth: "90%", marginBottom: grouped ? 4 : space.lg,
              backgroundColor: item.mine ? palette.brand : palette.surfaceAlt,
              paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: corners.lg, gap: space.xs,
              ...(item.mine ? { borderBottomRightRadius: space.xs } : { borderBottomLeftRadius: space.xs }),
            }}>
              {item.order && <OrderLink order={item.order} onPress={id => open({ mode: "detail", id })} />}
              <Txt selectable tone={item.mine ? "onBrand" : "ink"}>{item.body}</Txt>
              <View style={[rtlRow, { flexWrap: "wrap", gap: space.xs }]}>
                <Txt kind="caption" tone={item.mine ? "onBrand" : "soft"}>{noticeTime(item.at)}</Txt>
                {item.mine && <ScreenTransition kind="fade" transitionKey={item.read ? "read" : "sent"} fill={false}
                  style={[rtlRow, { gap: space.xs }]}>
                  {item.read ? <CheckCheck size={16} color={palette.onBrand} aria-hidden /> : <Check size={15} color={palette.onBrand} aria-hidden />}
                  <Txt kind="caption" tone="onBrand" accessibilityLabel={item.readAt ? "قُرئت " + formatDate(item.readAt) : undefined}>
                    {item.read ? "قُرئت" : "أُرسلت"}
                  </Txt>
                </ScreenTransition>}
              </View>
            </ScreenTransition>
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
