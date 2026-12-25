// A conversation on screen, for both sides: day lines, «رسائل جديدة» where she left off, runs of bubbles with a quote and
// a product's card, and the state of her own messages in words. It opens at what is new, stays at the end while she is
// there, and never pulls her down while she reads above: a button says that something new came. Older messages join above
// without moving what she is reading. A message counts as seen only here: really inside the window, the page in front.
import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, AppState, Platform, Pressable, ScrollView, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { T, rtlRow } from "../internal";
import { duration, ease, native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion, useUITheme } from "../theme";
import { ChatBubble } from "./ChatBubble";
import { ProductNote, QuoteNote } from "./ProductNote";
import { ReadTicks, type TickState } from "./ReadTicks";
import { CAN_RETRY, hourLabel, quoteOf, refusalWords, rowsOf, type ChatMessage, type ChatProduct, type ChatQuote, type Row, type Thread } from "./thread";

const STATES: Record<TickState, string> = { sending: "جارٍ الإرسال", sent: "تم الإرسال", read: "تمت القراءة" };
const NEAR = 90;
const web = Platform.OS === "web";
const inFront = () => (web ? typeof document !== "undefined" && document.visibilityState === "visible" && document.hasFocus() : AppState.currentState == null || AppState.currentState === "active");

export type ChatWords = { money: (n: number) => string; /** Figures as the app writes them. */ digits: (text: string) => string; /** A product's name as the app shows it on its own cards. */ name?: (text: string) => string; /** The app speaks to its reader in the feminine (the seller's). */ her?: boolean };
export type ChatThreadProps = {
  thread: Thread; /** The other side's name, over a quote. */ peer: string; words: ChatWords;
  /** The first unread message as the conversation opened. */ newFrom: number | null;
  seen: (seq: number) => void; older: () => Promise<unknown>;
  reply?: (quote: ChatQuote) => void; openProduct?: (product: ChatProduct) => void; retry: (key: string) => void; drop: (key: string) => void;
  empty?: ReactNode; bottom?: number;
};

export function ChatThread({ thread, peer, words, newFrom, seen, older, reply, openProduct, retry, drop, empty, bottom = 0 }: ChatThreadProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [now, setNow] = useState(() => Date.now());
  // The line of what was new stays where it was while she reads.
  const [line] = useState(newFrom);
  const rows = useMemo(() => rowsOf(thread, { now, newFrom: line }), [thread, now, line]);
  // What was here as it opened comes without a word; only what arrives after it rises in.
  const [opened] = useState(() => ({ seq: thread.messages.at(-1)?.seq ?? 0, keys: new Set(thread.waiting.map((w) => w.key)) }));
  const [paging, setPaging] = useState(false);
  const [below, setBelow] = useState(false);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const at = useRef({ y: 0, view: 0, content: 0, end: true, placed: false, growing: false, last: "", spots: new Map<string, { y: number; h: number }>(), told: 0 });
  const latest = useRef({ rows, seen, older, more: thread.more, my: thread.room?.my_read ?? 0 });
  useEffect(() => { latest.current = { rows, seen, older, more: thread.more, my: thread.room?.my_read ?? 0 }; });

  /** The furthest message from the other side that has really been in the window. */
  const look = useCallback(() => {
    const s = at.current;
    if (!s.placed || !inFront()) return;
    let upto = 0;
    for (const row of latest.current.rows) {
      if (row.kind !== "message" || row.message.mine) continue;
      const spot = s.spots.get(row.key);
      // Its end is in the window; a message taller than the window counts once the window is all inside it.
      if (spot && spot.y + Math.min(spot.h, s.view) <= s.y + s.view + 4) upto = Math.max(upto, row.message.seq);
    }
    if (upto > Math.max(latest.current.my, s.told)) { s.told = upto; latest.current.seen(upto); }
  }, []);
  useEffect(() => {
    const again = () => { setNow(Date.now()); look(); };
    const state = AppState.addEventListener("change", again);
    if (web && typeof window !== "undefined") window.addEventListener("focus", again);
    return () => { state.remove(); if (web && typeof window !== "undefined") window.removeEventListener("focus", again); };
  }, [look]);

  const toEnd = useCallback((animated: boolean) => { scroller.current?.scrollToEnd({ animated }); }, []);
  const page = useCallback(() => {
    if (at.current.growing || !latest.current.more) return;
    at.current.growing = true; setPaging(true);
    void latest.current.older().finally(() => { setPaging(false); setTimeout(() => { at.current.growing = false; }, 60); });
  }, []);
  const grew = (height: number) => {
    const s = at.current, before = s.content, end = rows.at(-1)?.key ?? "", came = end !== s.last;
    s.content = height;
    if (!s.placed) {
      if (!rows.length || !s.view) { s.last = end; return; }
      s.placed = true; s.last = end;
      const fresh = s.spots.get("new");
      // At the line of what is new, with a little of what came before it; at the end when nothing is.
      if (fresh && height - fresh.y > s.view) { s.end = false; scroller.current?.scrollTo({ y: Math.max(0, fresh.y - 72), animated: false }); }
      else toEnd(false);
      setTimeout(look, 250);
      return;
    }
    s.last = end;
    const mine = came && (rows.at(-1)?.kind === "waiting" || (rows.at(-1) as Extract<Row, { kind: "message" }>)?.message?.mine);
    if (!came && s.growing) { scroller.current?.scrollTo({ y: s.y + height - before, animated: false }); return; }
    if (s.end || mine) { s.end = true; toEnd(!reduced && came); setTimeout(look, 350); }
    else if (came) setBelow(true);
  };
  // A short conversation fills no more than the window, so its height says nothing when a message joins: the rows do.
  const settle = useRef(grew);
  useEffect(() => { settle.current = grew; });
  useEffect(() => {
    const wait = setTimeout(() => { const s = at.current; if (!s.placed && s.view) settle.current(s.content); look(); }, 300);
    return () => clearTimeout(wait);
  }, [rows, look]);
  const moved = (y: number) => {
    const s = at.current;
    s.y = y; s.end = s.content - y - s.view < NEAR;
    if (s.end && below) setBelow(false);
    if (y < 160 && s.placed) page();
    look();
  };
  const jump = (id: string) => {
    const row = rows.find((r) => r.kind === "message" && r.message.id === id), spot = row && at.current.spots.get(row.key);
    if (spot) scroller.current?.scrollTo({ y: Math.max(0, spot.y - 80), animated: !reduced });
  };
  const place = (key: string) => ({ onLayout: (e: { nativeEvent: { layout: { y: number; height: number } } }) => { at.current.spots.set(key, { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }); } });

  const quote = (q: ChatQuote | null | undefined, mine: boolean) => q ? <QuoteNote who={q.mine ? "أنت" : peer} words={q.body || (q.product && (words.name ?? words.digits)(q.product)) || "منتج"} mine={mine} open={() => jump(q.id)} testID={`quote-${q.id}`} /> : null;
  const card = (p: ChatProduct | null | undefined, id: string) => p ? <ProductNote product={p} money={words.money} digits={words.name ?? words.digits} open={openProduct && p.now?.state !== "hidden" ? () => openProduct(p) : undefined} testID={`card-of-${id}`} /> : null;
  const head = (q: ChatQuote | null | undefined, p: ChatProduct | null | undefined, id: string, mine: boolean) => (q || p ? <>{quote(q, mine)}{card(p, id)}</> : undefined);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroller} testID="chat-thread" accessibilityLabel={`المحادثة مع ${peer}`} accessibilityRole={"log" as never} style={{ flex: 1, ...(web ? { overflowAnchor: "none" } as object : {}) }} scrollEventThrottle={32} keyboardShouldPersistTaps="handled"
        onLayout={(e) => { const s = at.current; s.view = e.nativeEvent.layout.height; if (s.placed && s.end) toEnd(false); else if (!s.placed && s.content) grew(s.content); look(); }}
        onContentSizeChange={(_, h) => grew(h)} onScroll={(e) => moved(e.nativeEvent.contentOffset.y)}
        contentContainerStyle={{ flexGrow: 1, justifyContent: rows.length || !empty ? "flex-end" : "center", width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 + bottom }}>
        {thread.more && <View style={{ height: 44, alignItems: "center", justifyContent: "center" }}>
          {paging ? <ActivityIndicator color={theme.brand} accessibilityLabel="جارٍ تحميل الرسائل الأقدم" />
            : <Pressable onPress={page} accessibilityRole="button" testID="chat-older" style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", paddingHorizontal: 16, opacity: pressed ? 0.6 : 1 })}><T size={13} bold color={theme.brand}>الرسائل الأقدم</T></Pressable>}
        </View>}
        {!rows.length && empty}
        {rows.map((row) => row.kind === "day"
          ? <View key={row.key} {...place(row.key)} style={{ alignItems: "center", paddingTop: 4, paddingBottom: 14 }}><T size={12} color={theme.inkSoft} accessibilityRole="header">{words.digits(row.label)}</T></View>
          : row.kind === "new"
          ? <View key={row.key} {...place(row.key)} testID="chat-new-line" style={[rtlRow, { gap: 10, paddingBottom: 14 }]}><Line /><T size={12} bold color={theme.brand}>رسائل جديدة</T><Line /></View>
          : row.kind === "message"
          ? <View key={row.key} {...place(row.key)}><Message row={row} words={words} arrive={!row.message.mine && row.message.seq > opened.seq && !opened.keys.has(row.message.key ?? "")} reply={reply && !row.message.mine ? () => reply(quoteOf(row.message)) : undefined}
              header={head(row.message.reply, row.message.product, row.message.id, row.message.mine)} /></View>
          : <View key={row.key} {...place(row.key)} testID={`waiting-${row.waiting.key}`}>
              <ChatBubble mine body={row.waiting.body} pending={row.waiting.state === "sending"} arrive={!opened.keys.has(row.waiting.key)} grouped={row.waiting.state !== "sending"}
                header={head(row.waiting.reply, row.waiting.product, row.key, true)}
                footer={row.waiting.state === "sending" ? <ReadTicks state="sending" words={STATES} color={theme.onBrand} testID="chat-sending" /> : undefined} />
              {row.waiting.state !== "sending" && <View accessibilityLiveRegion="polite" style={[rtlRow, { gap: 4, flexWrap: "wrap", paddingBottom: 12 }]}>
                <T size={13} color={theme.danger} style={{ flexShrink: 1 }}>{row.waiting.state === "unsure" ? "لم يصلنا تأكيد الإرسال." : refusalWords(row.waiting.code, words.her)}</T>
                {(row.waiting.state === "unsure" || CAN_RETRY.has(row.waiting.code ?? "")) && <Act label={words.her ? "أعيدي الإرسال" : "أعد الإرسال"} onPress={() => retry(row.waiting.key)} testID={`retry-${row.waiting.key}`} />}
                <Act label={row.waiting.state === "unsure" ? "إخفاء" : words.her ? "عدّلي الرسالة" : "عدّل الرسالة"} quiet onPress={() => drop(row.waiting.key)} testID={`drop-${row.waiting.key}`} />
              </View>}
            </View>)}
      </ScrollView>
      <Below shown={below} onPress={() => { at.current.end = true; setBelow(false); toEnd(!reduced); }} />
    </View>
  );
}

const Line = () => { const theme = useUITheme(); return <View style={{ flex: 1, height: 1, backgroundColor: theme.line }} />; };
function Act({ label, quiet, onPress, testID }: { label: string; quiet?: boolean; onPress: () => void; testID?: string }) {
  const theme = useUITheme();
  return <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}><T size={13} bold color={quiet ? theme.inkSoft : theme.brand}>{label}</T></Pressable>;
}

function Message({ row, words, arrive, header, reply }: { row: Extract<Row, { kind: "message" }>; words: ChatWords; arrive: boolean; header?: ReactNode; reply?: () => void }) {
  const theme = useUITheme();
  const { message: m, joined, status } = row, ink = m.mine ? theme.onBrand : theme.inkSoft;
  const footer = !joined || status ? <>
    <T size={12} color={ink} style={{ lineHeight: 18 }}>{words.digits(hourLabel(m.at))}</T>
    {status && <ReadTicks state={status} words={STATES} color={ink} testID={`state-${m.seq}`} />}
  </> : undefined;
  const bubble = <ChatBubble mine={m.mine} body={m.body} grouped={joined} arrive={arrive} wide={!!reply} header={header} footer={footer} testID={`message-${m.seq}`} />;
  if (!reply) return bubble;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
      <View style={{ flexShrink: 1, minWidth: 0 }}>{bubble}</View>
      <Pressable onPress={reply} accessibilityRole="button" accessibilityLabel={`رد على: ${m.body || m.product?.name || "الرسالة"}`} testID={`reply-${m.seq}`}
        style={({ pressed }) => ({ width: 44, height: 44, marginBottom: joined ? 0 : 12, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
        <Svg width={18} height={18} viewBox="0 0 24 24" aria-hidden><Path d="M15 6 L21 12 L15 18 M21 12 H9 A6 6 0 0 0 3 18" stroke={theme.inkSoft} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
      </Pressable>
    </View>
  );
}

/** «رسائل جديدة» over the end of the list while she reads above. */
function Below({ shown, onPress }: { shown: boolean; onPress: () => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [show] = useState(() => new Animated.Value(0));
  const [here, setHere] = useState(false);
  if (shown && !here) setHere(true);
  useEffect(() => {
    const to = shown ? 1 : 0, land = () => { show.setValue(to); if (!shown) setHere(false); };
    if (reduced) { land(); return undefined; }
    return landRun(Animated.timing(show, { toValue: to, duration: duration.feedback, easing: ease.out, useNativeDriver: native }), land, duration.feedback);
  }, [shown, reduced, show]);
  if (!here) return null;
  return (
    <Animated.View pointerEvents={shown ? "box-none" : "none"} style={{ position: "absolute", bottom: 10, left: 0, right: 0, alignItems: "center", opacity: show, transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
      <Pressable onPress={onPress} accessibilityRole="button" testID="chat-below" style={({ pressed }) => [rtlRow, { gap: 6, minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: theme.brand, opacity: pressed ? 0.85 : 1 }]}>
        <T size={14} bold color={theme.onBrand}>رسائل جديدة</T>
        <Svg width={16} height={16} viewBox="0 0 24 24" aria-hidden><Path d="M12 5 V19 M6 13 L12 19 L18 13" stroke={theme.onBrand} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
      </Pressable>
    </Animated.View>
  );
}
