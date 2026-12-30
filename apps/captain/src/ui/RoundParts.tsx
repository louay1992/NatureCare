// The pieces of a captain's statement of his round, the same for the round that is open and for the ones he closed: the lead
// card, how the sum is made, the result of his count, and the lists behind the numbers.
//
// Motion: the blocks rise in turn on first sight (45 ms apart); the sum rolls to its new value when a movement arrives; the three
// cells of the count's result land one after the other, the difference last. Reduced motion: everything is simply there.
import React, { useContext, useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type TextStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { AnimatedLogo as KitLogo, Landing, StateGlyph } from "@naturecare/ui";
import { Empty, Icon, RollingNumber, Sheet, StatusBadge, Text, UiContext, useTheme } from "./primitives";
import { EyeToggle, signed } from "./Finance";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { money, statusLook } from "../domain/model";
import { heldLines, moneyWith, ownMoney, pendingCount, shamExpected, stillInRound, wageLines, type GapReason } from "../domain/round-count";
import { clock, roundMoneyRows, windowLabel, type CashCount, type RoundLine, type RoundMethod, type RoundSummary, type RoundWages } from "../domain/operations34";
import type { Order } from "../domain/types";

export type Money = (n: number) => string;
export const useMoney = (hidden: boolean, currency: string): Money => (n) => (hidden ? "••••" : money(n, currency));
const figures = { fontVariant: ["tabular-nums"] as "tabular-nums"[] };
/** Short facts beside each other, or each on a line of its own where they have no room: never broken inside a fact. */
export function Facts({ parts, style, gap = 12, testID }: { parts: string[]; style: StyleProp<TextStyle>; gap?: number; testID?: string }) {
  const { s } = useTheme();
  return <View testID={testID} style={[s.row, { flexWrap: "wrap", columnGap: gap, rowGap: 0 }]}>{parts.map((part) => <Text key={part} style={[style, figures]}>{part}</Text>)}</View>;
}
/** The size at which a figure stands whole in `room`, at the text size he chose: a sum is never cut. */
function useFit() {
  const { fontScale } = useWindowDimensions(), { prefs } = useContext(UiContext);
  const scale = Math.max(1, fontScale) * (prefs.font === "large" ? 1.15 : 1);
  return (length: number, room: number, most: number) => Math.min(most, Math.floor(room / (length * 0.58 * scale)));
}

/** A block of the statement: it rises in its turn the first time it is seen, and is simply there when he comes back to it. */
export function Block({ order, play = true, onLayout, children }: { order: number; play?: boolean; onLayout?: (event: LayoutChangeEvent) => void; children: React.ReactNode }) {
  return <Landing from={{ y: 10 }} ms={260} delay={45 * order} play={play} onLayout={onLayout}>{children}</Landing>;
}
/** A page of the window that is left for an inner one and comes back where he left it: `places` is what the window remembers. */
export function KeptScroll({ page, places, place, testID, children }: {
  page: React.RefObject<React.ComponentRef<typeof ScrollView> | null>; places: Map<string, number>; place: string; testID: string; children: React.ReactNode;
}) {
  const { s } = useTheme();
  const waits = useRef<number | null>(null);
  useEffect(() => { waits.current = places.get(place) ?? 0; }, [places, place]);
  const settle = (height: number) => {
    const y = waits.current;
    if (y && height > y) { waits.current = 0; page.current?.scrollTo({ y, animated: false }); }
  };
  return (
    // Until its content is long enough again there is no place to remember.
    <ScrollView ref={page} testID={testID} scrollEventThrottle={48} contentContainerStyle={s.content}
      onScroll={(e) => { if (!waits.current) places.set(place, e.nativeEvent.contentOffset.y); }}
      onScrollBeginDrag={() => { waits.current = 0; }} onContentSizeChange={(_width, height) => settle(height)}>
      {children}
    </ScrollView>
  );
}
export function BlockTitle({ title, action, onAction, testID }: { title: string; action?: string; onAction?: () => void; testID?: string }) {
  const { colors, s } = useTheme();
  return (
    <View style={[s.row, { minHeight: 44, paddingHorizontal: 4, marginBottom: 2 }]}>
      <Text accessibilityRole="header" style={{ flex: 1, fontSize: 16, fontWeight: "700" }}>{title}</Text>
      {!!action && (
        <Pressable testID={testID} accessibilityRole="button" onPress={onAction} hitSlop={4} style={({ pressed }) => [s.row, { gap: 4, minHeight: 44, opacity: pressed ? 0.6 : 1 }]}>
          <Text style={{ fontSize: 14, fontWeight: "700", color: colors.primary }}>{action}</Text>
          <Icon name="leftArrow" size={14} color={colors.primary} />
        </Pressable>
      )}
    </View>
  );
}

/** The first thing he reads, on the deep green of «المتبقي للإدارة»: what must be with him, how many he delivered, and what he earned. */
export function RoundLead({ round, title, period, past = false, currency, hidden, onToggleHidden, onDelivered, onWages, stamp }: {
  round: Pick<RoundSummary, "cash" | "money" | "wages" | "delivered">;
  /** The number of a closed statement. */
  title?: string;
  period: string;
  past?: boolean;
  currency: string;
  hidden: boolean;
  onToggleHidden?: () => void;
  onDelivered?: () => void;
  onWages?: () => void;
  /** The stamp of a statement he closed just now. */
  stamp?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  const { width } = useWindowDimensions();
  const m = useMoney(hidden, currency), fit = useFit();
  const now = moneyWith(round), sham = now.kind === "held" ? shamExpected(round, false) : 0;
  const label = now.kind === "owed" ? "لك عند الإدارة" : !round.cash ? "المطلوب للإدارة" : past ? "كان يجب أن يكون معك" : "يجب أن يكون معك";
  // The digits loud and always on one line, the currency at half their size beside them.
  const size = Math.max(24, Math.min(40, Math.floor((Math.min(width, 760) - 84) / (money(now.value, currency).length * 0.58))));
  const note = now.kind === "none" ? ["لا نقد للإدارة معك"] : now.kind === "owed" ? ["ولا يجب أن يكون معك نقد للإدارة"]
    : sham > 0 ? [`نقداً ${m(round.cash!.pocket)}،`, `و${m(sham)} في شام كاش`] : [];
  const wages = round.wages?.total;
  const facts: { key: string; icon: string; label: string; value: string; onPress?: () => void }[] = [
    { key: "delivered", icon: "checkc", label: "الطلبات المسلّمة", value: round.delivered.length ? countAr(round.delivered.length, ORDERS) : past ? "لا طلبات" : "لا طلبات بعد", onPress: round.delivered.length ? onDelivered : undefined },
    ...(wages === undefined ? [] : [{ key: "wages", icon: "cash", label: "أجورك", value: m(wages), onPress: wages ? onWages : undefined }]),
  ];
  const room = (Math.min(width, 760) - 24 - 32 - 8 * (facts.length - 1)) / facts.length - 12;
  return (
    <LinearGradient testID="round-lead" colors={colors.dark ? ["#123528", "#1E4F3E"] : [colors.navy, colors.action]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }}
      style={{ borderRadius: 20, paddingHorizontal: 16, paddingTop: title ? 14 : 6, paddingBottom: 6, overflow: "hidden" }}>
      <View pointerEvents="none" style={{ position: "absolute", left: -22, top: -26, opacity: 0.08 }}><KitLogo size={150} active={false} label="" /></View>
      <View style={[s.row, { gap: 6 }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {!!title && <Text accessibilityRole="header" style={{ color: "#fff", fontSize: 20, fontWeight: "700" }}>{title}</Text>}
          <Text testID="round-period" style={{ color: "rgba(255,255,255,.86)", fontSize: 13 }}>{period}</Text>
        </View>
        {!!onToggleHidden && <EyeToggle hidden={hidden} onPress={onToggleHidden} />}
      </View>
      <View style={[s.row, { gap: 8, marginTop: title ? 10 : 2 }]}>
        <Text style={{ flex: 1, color: "#fff", fontSize: 15, fontWeight: "700" }}>{label}</Text>
        {stamp}
      </View>
      {hidden
        ? <Text testID="round-must" accessibilityLabel="المبلغ مخفي" style={{ color: "#fff", fontSize: 36, fontWeight: "700" }}>••••</Text>
        : <View accessible accessibilityLabel={`${label} ${money(now.value, currency)}`} style={[s.row, { gap: 7, alignItems: "baseline" }]}>
            <RollingNumber testID="round-must" lines={1} value={now.value} format={(n) => money(n, "").trim()} style={{ color: "#fff", fontSize: size, fontWeight: "700", ...figures }} />
            <Text style={{ color: "rgba(255,255,255,.86)", fontSize: Math.round(size * 0.46), fontWeight: "700" }}>{currency}</Text>
          </View>}
      {!!note.length && <Facts testID="round-note" gap={5} parts={note} style={{ color: "rgba(255,255,255,.9)", fontSize: 14 }} />}
      <View style={[s.row, { gap: 8, marginTop: 10, borderTopWidth: 1, borderColor: "#ffffff33", alignItems: "stretch" }]}>
        {facts.map((f) => (
          <Pressable key={f.key} testID={"round-" + f.key} disabled={!f.onPress} onPress={f.onPress} accessibilityRole={f.onPress ? "button" : "text"}
            accessibilityLabel={`${f.label}: ${hidden && f.key === "wages" ? "مخفي" : f.value}`}
            style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: 60, justifyContent: "space-between", paddingVertical: 5, paddingHorizontal: 6, borderRadius: 12, backgroundColor: pressed ? "#ffffff2b" : "transparent" })}>
            <View style={[s.row, { gap: 6 }]}>
              <Icon name={f.icon} size={14} color="rgba(255,255,255,.86)" />
              <Text style={{ flex: 1, color: "rgba(255,255,255,.86)", fontSize: 13, fontWeight: "700" }}>{f.label}</Text>
              {!!f.onPress && <Icon name="leftArrow" size={13} color="rgba(255,255,255,.7)" />}
            </View>
            <Text numberOfLines={1} style={{ color: "#fff", fontSize: fit(f.value.length, room, 18), fontWeight: "700", ...figures }}>{f.value}</Text>
          </Pressable>
        ))}
      </View>
    </LinearGradient>
  );
}

function Line({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID?: string }) {
  const { colors, s } = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={[s.row, { gap: 10, minHeight: strong ? 38 : 32 }]}>
      <Text style={strong ? { flex: 1, fontWeight: "700" } : { flex: 1, fontSize: 14, color: colors.muted }}>{label}</Text>
      <Text testID={testID} style={{ fontSize: strong ? 17 : 15, fontWeight: "700", color: strong ? colors.primary : colors.text, ...figures }}>{value}</Text>
    </View>
  );
}
/** How the sum is made: from the beginning of the round to what he owes, and from there to what must be with him. */
export function RoundLines({ round, hidden, currency, past = false }: { round: Pick<RoundSummary, "cash" | "money">; hidden: boolean; currency: string; past?: boolean }) {
  const { colors, s } = useTheme();
  const m = useMoney(hidden, currency), held = round.cash ? heldLines(round.cash) : [], closing = Number(round.money.closing), was = past ? "كان " : "";
  const text = (line: RoundLine) => (line.key === "opening" && line.value >= 0 ? m(line.value) : signed(line.value, m));
  const rule = <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />;
  return (
    <View testID="round-money" style={[s.card, { paddingVertical: 8, gap: 0 }]}>
      {roundMoneyRows(round.money).map((line) => <Line key={line.key} label={line.label} value={text(line)} testID={"round-line-" + line.key} />)}
      {rule}
      <Line strong label={was + (closing < 0 ? "لك عند الإدارة" : "المطلوب للإدارة")} value={m(Math.abs(closing))} testID="round-closing" />
      {held.map((line) => <Line key={line.key} label={line.label} value={signed(line.value, m)} testID={"round-line-" + line.key} />)}
      {!!held.length && rule}
      {!!held.length && <Line strong label={was + "يجب أن يكون معك"} value={m(Math.max(Number(round.cash!.held), 0))} testID="round-held" />}
    </View>
  );
}

/** What was expected, what he counted, and the difference, told by its word as well as its colour. */
export function CountResult({ count, hidden, play = true }: { count: Pick<CashCount, "expected" | "total" | "gap">; hidden: boolean; play?: boolean }) {
  const { colors, s } = useTheme();
  const { width } = useWindowDimensions(), fit = useFit();
  // Figures alone: the currency stands above them on the page, and three of it would leave the digits no room.
  const m = useMoney(hidden, ""), gap = Number(count.gap), even = !gap;
  const tone = even ? { ink: colors.green, fill: colors.successFill } : gap < 0 ? { ink: colors.red, fill: colors.dangerFill } : { ink: colors.warning, fill: colors.warningFill };
  const cells = [
    { key: "expected", label: "المتوقع", value: m(Math.max(Number(count.expected), 0)), ink: colors.text, fill: colors.soft },
    { key: "counted", label: "عددت", value: m(Number(count.total)), ink: colors.text, fill: colors.soft },
    { key: "gap", label: even ? "الفرق" : gap < 0 ? "ينقصك" : "معك زيادة", value: even ? "مطابق" : m(Math.abs(gap)), ...tone },
  ];
  // Side by side while the longest of them stands whole at a readable size, or each on its own line.
  const beside = fit(Math.max(...cells.map((c) => c.value.length)), (Math.min(width, 760) - 24 - 26 - 12) / 3 - 14, 17), lines = beside < 13;
  return (
    <View testID="round-result" accessible accessibilityLiveRegion="polite" accessibilityLabel={`المتوقع ${cells[0].value}، عددت ${cells[1].value}، ${even ? "مطابق" : cells[2].label + " " + cells[2].value}`}
      style={lines ? { gap: 6 } : [s.row, { gap: 6, alignItems: "stretch" }]}>
      {cells.map((c, i) => (
        <Landing key={c.key} play={play} from={{ y: 8, scale: i === 2 ? 0.94 : 1 }} ms={240} delay={60 + i * 70} style={lines ? undefined : { flex: 1 }}>
          <View style={[{ borderRadius: 13, paddingVertical: 8, paddingHorizontal: lines ? 11 : 7, gap: 1, backgroundColor: c.fill }, lines ? s.row : { flex: 1 }]}>
            <Text numberOfLines={1} style={{ flexGrow: lines ? 1 : 0, fontSize: 13, color: i === 2 ? c.ink : colors.muted, fontWeight: i === 2 ? "700" : "400" }}>{c.label}</Text>
            <View style={[s.row, { gap: 4 }]}>
              <Text testID={"round-result-" + c.key} numberOfLines={1} style={{ flexShrink: 1, fontSize: lines ? 17 : beside, fontWeight: "700", color: c.ink, ...figures }}>{c.value}</Text>
              {i === 2 && even && <StateGlyph meaning="done" size={18} play={play} />}
            </View>
          </View>
        </Landing>
      ))}
    </View>
  );
}

const reasonIcon = (go: GapReason["go"]) => !go ? "clock" : ({ order: "receipt", round: "clock", peer: "swap", pickups: "handcash", payments: "payout", own: "cash", count: "calc" } as const)[go.to];
/** Where the difference may come from: questions out of the round's own records, never a verdict. */
export function GapReasons({ reasons, onGo }: { reasons: GapReason[]; onGo: (go: NonNullable<GapReason["go"]>) => void }) {
  const { colors, s } = useTheme();
  const none: GapReason = { key: "none", title: "لا حركة واحدة تفسّر هذا الفرق", detail: "أعد عدّ الفئات الكبيرة أولاً، ثم راجع حركات الجولة", go: { to: "count" } };
  return (
    <View testID="round-reasons" style={{ gap: 2 }}>
      <View style={[s.row, { marginTop: 4 }]}>
        <Text style={{ flex: 1, fontWeight: "700", fontSize: 15 }}>من أين الفرق؟</Text>
        <Text style={[s.muted, { fontSize: 12 }]}>من سجل جولتك</Text>
      </View>
      {(reasons.length ? reasons : [none]).map((r, i) => (
        <Landing key={r.key} from={{ y: 8 }} ms={220} delay={280 + i * 45}>
          <Pressable testID={"round-reason-" + r.key} accessibilityRole={r.go ? "button" : "text"} disabled={!r.go} onPress={() => r.go && onGo(r.go)}
            style={({ pressed }) => [s.row, { minHeight: 58, gap: 10, paddingVertical: 7, borderTopWidth: i ? 1 : 0, borderColor: colors.border, opacity: pressed ? 0.65 : 1 }]}>
            <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}><Icon name={reasonIcon(r.go)} size={18} color={colors.primary} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontWeight: "700", fontSize: 15 }}>{r.title}</Text>
              <Text style={[s.muted, { fontSize: 13 }]}>{r.detail}</Text>
            </View>
            {!!r.go && <Icon name="leftArrow" size={14} color={colors.muted} />}
          </Pressable>
        </Landing>
      ))}
      <Text style={[s.muted, { fontSize: 12 }]}>احتمالات للمراجعة، وليست حكماً.</Text>
    </View>
  );
}

/** What stays with him: the orders and the parcels, each group by its count. `closed`: its round is over already. */
export function stillRows(p: RoundSummary, left: ReturnType<typeof stillInRound>, m: Money, closed: boolean) {
  const away = p.cash ? p.cash.handed + p.cash.given : 0;
  return [
    { kind: "open" as const, icon: "truck", label: "طلبات لم تُسلَّم بعد", detail: closed ? "" : "تنتقل إلى جولتك التالية", n: left.open.length },
    { kind: "postponed" as const, icon: "calendar", label: "مؤجّلة ومتابعة", detail: "", n: (p.postponed?.length ?? 0) + left.later.length },
    { kind: "returns" as const, icon: "undo", label: "طرود للإعادة", detail: closed ? "" : "تبقى معك حتى تستلمها الإدارة", n: p.returns?.length ?? 0 },
    { kind: "pending" as const, icon: "clock", label: "تنتظر التأكيد", detail: !closed && away > 0 ? `${m(away)} ليست ضمن ما يجب أن يكون معك` : "", n: (p.pendingPayments?.length ?? 0) + (p.pendingPeer?.length ?? 0) },
  ].filter((x) => x.n);
}

/** A line that opens what stands behind its number. */
export function RoundRow({ icon, label, detail, value, onPress, first, testID }: {
  icon: string; label: string; detail?: string; value?: string; onPress?: () => void; first?: boolean; testID?: string;
}) {
  const { colors, s } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole={onPress ? "button" : "text"} disabled={!onPress} onPress={onPress}
      accessibilityLabel={[label, value, detail].filter(Boolean).join("، ")}
      style={({ pressed }) => [s.row, { minHeight: 56, gap: 10, paddingVertical: 6, borderTopWidth: first ? 0 : 1, borderColor: colors.border, opacity: pressed ? 0.65 : 1 }]}>
      <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}><Icon name={icon} size={19} color={colors.primary} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontWeight: "700", fontSize: 15 }}>{label}</Text>
        {!!detail && <Text style={[s.muted, { fontSize: 13 }]}>{detail}</Text>}
      </View>
      {!!value && <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary, backgroundColor: colors.soft, borderRadius: 9, paddingHorizontal: 8, ...figures }}>{value}</Text>}
      {!!onPress && <Icon name="leftArrow" size={14} color={colors.muted} />}
    </Pressable>
  );
}

// ───────── The lists behind the numbers ─────────
/** The list of the round he has open. One he left for a record of it opens again when he is back: `covered` while the record lies over
 *  the page, or with the page itself after another page. */
export function useRoundList(lists: Map<string, RoundListKind>, place: string, covered: boolean) {
  const [list, setList] = useState<RoundListKind | null>(() => lists.get(place) ?? null);
  useEffect(() => {
    if (covered) return;
    const was = lists.get(place);
    lists.delete(place);
    if (was) queueMicrotask(() => setList(was));
  }, [covered, lists, place]);
  const leaveList = () => { if (list) lists.set(place, list); setList(null); };
  return { list, setList, leaveList };
}
export type RoundListKind = "delivered" | "wages" | "open" | "postponed" | "returns" | "pending";
const listTitle: Record<RoundListKind, string> = {
  delivered: "الطلبات المسلّمة", wages: "أجورك في الجولة", open: "طلبات لم تُسلَّم بعد", postponed: "مؤجّلة ومتابعة", returns: "طرود للإعادة", pending: "تنتظر التأكيد",
};
const methodText: Record<RoundMethod, string> = { cash: "نقداً", sham: "بشام كاش", admin: "دُفع للإدارة", wallet: "من الرصيد", shipping: "عبر شركة الشحن" };

export function RoundList({ kind, round, open = [], later = [], hidden, currency, onOrder, onPeer, onPayments, onClose, onLeave }: {
  kind: RoundListKind;
  round: RoundSummary;
  open?: Order[];
  later?: Order[];
  hidden: boolean;
  currency: string;
  onOrder: (id: string) => void;
  onPeer?: (kind: "cash" | "stock", id: string) => void;
  onPayments?: () => void;
  onClose: () => void;
  /** He opens one of its rows: the way back finds the list open again. */
  onLeave: () => void;
}) {
  const { colors, s } = useTheme();
  const m = useMoney(hidden, currency);
  const leave = (then: () => void) => () => { onLeave(); then(); };
  const row = (key: string, title: string, detail: string, end: React.ReactNode, onPress?: () => void) => (
    <Pressable key={key} testID={"round-item-" + key} accessibilityRole={onPress ? "button" : "text"} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => [s.row, { minHeight: 58, gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderColor: colors.border, opacity: pressed ? 0.65 : 1 }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontWeight: "700", fontSize: 15 }}>{title}</Text>
        {!!detail && <Text style={[s.muted, { fontSize: 13 }]}>{detail}</Text>}
      </View>
      {end}
      {!!onPress && <Icon name="leftArrow" size={14} color={colors.muted} />}
    </Pressable>
  );
  const sum = (label: string, value: number) => (
    <View key={label} style={{ flex: 1, borderRadius: 13, backgroundColor: colors.soft, paddingVertical: 8, paddingHorizontal: 10 }}>
      <Text style={[s.muted, { fontSize: 13 }]}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: "700", fontSize: 16, color: colors.primary, ...figures }}>{m(value)}</Text>
    </View>
  );
  const name = (no: number, customer: string) => `طلب ⁨#${no}⁩ · ${customer}`;
  const peers = round.pendingPeer ?? [], payments = round.pendingPayments ?? [];
  const empty = (kind === "delivered" ? round.delivered : kind === "open" ? open : kind === "postponed" ? [...round.postponed, ...later] : kind === "returns" ? round.returns
    : kind === "pending" ? [...peers, ...payments] : [1]).length === 0;
  return (
    <Modal visible transparent onRequestClose={onClose}>
      <Sheet edge testID={"round-list-" + kind} title={listTitle[kind]} onClose={onClose}>
        {empty && <Empty title="لا شيء هنا" detail="" />}
        {kind === "delivered" && !empty && (
          <>
            {/* These two stand in the statement: the list adds up to them. */}
            <View style={[s.row, { gap: 8 }]}>
              {sum("دخل عهدتك منها", Number(round.money.collections))}
              {round.wages && sum("أجورك منها", Number(round.wages.orders))}
            </View>
            <View>{round.delivered.map((x) => row(x.order_id, name(x.order_no, x.customer), [clock(x.at), x.method && methodText[x.method]].filter(Boolean).join(" · "),
              <View style={{ alignItems: "flex-start" }}>
                <Text style={{ fontWeight: "700", ...figures }}>{Number(x.amount) < 0 ? signed(x.amount, m) : m(x.amount)}</Text>
                {!!x.fee && <Text style={[s.muted, { fontSize: 12, ...figures }]}>أجرتك {m(x.fee)}</Text>}
              </View>, leave(() => onOrder(x.order_id))))}</View>
          </>
        )}
        {kind === "wages" && round.wages && <WageList wages={round.wages} own={ownMoney(round)} m={m} />}
        {kind === "open" && <View>{open.map((o) => row(o.id, name(o.order_no, o.customer_name), "ينتقل إلى جولتك التالية", <StatusBadge label={statusLook(o).label} tone="info" />, leave(() => onOrder(o.id))))}</View>}
        {kind === "postponed" && <View>
          {round.postponed.map((x) => row(x.order_id, name(x.order_no, x.customer), windowLabel(x.deliver_from, x.deliver_to), <StatusBadge label={x.confirmed ? "مؤكد" : "مقترح"} tone={x.confirmed ? "success" : "warning"} />, leave(() => onOrder(x.order_id))))}
          {later.map((o) => row(o.id, name(o.order_no, o.customer_name), "", <StatusBadge label={statusLook(o).label} tone="warning" />, leave(() => onOrder(o.id))))}
        </View>}
        {kind === "returns" && !empty && <>
          <Text style={[s.muted, { fontSize: 13 }]}>خرجت معك ثم أُلغيت أو أُرجعت. تُثبَّت إعادتها عندما تستلمها الإدارة.</Text>
          <View>{round.returns.map((x) => row(x.order_id, name(x.order_no, x.customer), countAr(x.pieces, PIECES), <StatusBadge label={x.status === "returned" ? "مرتجع" : "ملغى"} tone="danger" />, leave(() => onOrder(x.order_id))))}</View>
        </>}
        {kind === "pending" && !empty && (
          <View>
            {payments.map((x) => row(x.id, `${x.label} رقم ${x.request_no}`, `${clock(x.at)} · تؤكدها الإدارة\nسدّدتها، فلا تعدّها مع نقدك`, <Text style={{ fontWeight: "700", ...figures }}>{m(x.amount)}</Text>, onPayments && leave(onPayments)))}
            {peers.map((x) => row(x.id, `${x.direction === "in" ? "من" : "إلى"} ${x.party || "كابتن آخر"}`, [`${x.kind === "stock" ? "مناقلة بضاعة" : "تحويل نقد"} ⁨${x.reference}⁩`, pendingCount(x)].filter(Boolean).join("\n"),
              x.kind === "cash" && x.amount != null ? <Text style={{ fontWeight: "700", ...figures }}>{m(x.amount)}</Text> : null, onPeer && leave(() => onPeer(x.kind === "stock" ? "stock" : "cash", x.id))))}
          </View>
        )}
      </Sheet>
    </Modal>
  );
}
function WageList({ wages, own, m }: { wages: RoundWages; own: ReturnType<typeof ownMoney>; m: Money }) {
  const { colors, s } = useTheme();
  return (
    <View testID="round-wages-list" style={{ gap: 0 }}>
      {wageLines(wages).map((line) => <Line key={line.key} label={line.label} value={m(line.value)} />)}
      <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />
      <Line strong label="مجموع أجورك" value={m(Number(wages.total))} />
      {wages.sham > 0 && <Text style={[s.muted, { fontSize: 13, marginTop: 6 }]}>منها {m(wages.sham)} وصلت إلى حسابك بشام كاش مع قيمة الطلبات.</Text>}
      {own.sales > 0 && <Text testID="round-sales" style={[s.muted, { fontSize: 13, marginTop: 6 }]}>ولك معها {m(own.sales)} ربح بيعك الخاص.</Text>}
      {own.before > 0 && <Text style={[s.muted, { fontSize: 13, marginTop: 6 }]}>وكان لك عند الإدارة {m(own.before)} في بداية الجولة.</Text>}
      <Text style={[s.muted, { fontSize: 13, marginTop: 6 }]}>{own.words} لك، وليست ضمن المطلوب للإدارة.</Text>
    </View>
  );
}
