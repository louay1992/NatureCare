// The period a money page speaks of: four ways to say it on one line, and a window with a month for any other. A day after today cannot be
// chosen, and a year is the longest.
import React, { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Chip, L, LeafButton, RoundButton, alpha, leaf, useGutter, useLeaf } from "@naturecare/ui";
import { calendarOf, dayDate, monthAfter, monthNames, periodRange, periodWords, pickDay, quickRanges, spanDays, weekday, type Period, type Span } from "../domain/money-view";
import { damascusDay, shiftDay } from "../domain/operations34";
import { countAr, type CountForms } from "../domain/arabic";
import { MoneyWindow } from "./MoneyKit";

const DAYS: CountForms = { one: "يوم واحد", two: "يومين", few: "أيام", many: "يوماً" };
const names: [Exclude<Period, "custom">, string, string][] = [["today", "اليوم", "اليوم"], ["week", "7 أيام", "آخر 7 أيام"], ["month", "هذا الشهر", "هذا الشهر"]];

export function usePeriod(start: Period = "today", given?: Span) {
  const [today] = useState(() => damascusDay());
  const known = given && (["today", "week", "month"] as const).find((p) => { const r = periodRange(p, given, today); return r.from === given.from && r.to === given.to; });
  const [period, set] = useState<Period>(given ? known ?? "custom" : start);
  const [custom, setCustom] = useState<Span>(given ?? { from: shiftDay(today, -6), to: today }), [picking, pick] = useState(false);
  const span = periodRange(period, custom, today);
  return { today, period, span, set, picking, pick, words: periodWords(span, today), choose: (next: Span) => { setCustom(next); set("custom"); pick(false); } };
}
export type PeriodState = ReturnType<typeof usePeriod>;

/** A line of chips that runs past the page's edge: it begins at its right end, and fades where more is hidden. */
export function ChipLine({ children, label, role, testID }: { children: React.ReactNode; label?: string; role?: "radiogroup"; testID?: string }) {
  const c = useLeaf(), side = useGutter(), scroll = useRef<React.ElementRef<typeof ScrollView>>(null), at = useRef({ x: 0, view: 0, full: 0, touched: false }), [more, setMore] = useState({ left: false, right: false });
  const measure = () => {
    const { x, view, full } = at.current, past = full - view, next = { left: past > 4 && x > 4, right: past > 4 && x < past - 4 };
    setMore((was) => (was.left === next.left && was.right === next.right ? was : next));
  };
  const settle = () => { const now = at.current; if (!now.touched && now.view && now.full > now.view) { scroll.current?.scrollToEnd({ animated: false }); now.x = now.full - now.view; } measure(); };
  const edge = (end: "left" | "right") => <LinearGradient pointerEvents="none" colors={end === "left" ? [c.bg, alpha(c.bg, 0)] : [alpha(c.bg, 0), c.bg]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: "absolute", top: 0, bottom: 0, [end]: 0, width: 36 }} />;
  return (
    <View style={{ marginHorizontal: -side }}>
      <ScrollView ref={scroll} testID={testID} horizontal showsHorizontalScrollIndicator={false} accessibilityRole={role} accessibilityLabel={label} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} scrollEventThrottle={32}
        onScrollBeginDrag={() => { at.current.touched = true; }} onScroll={(event) => { at.current.x = event.nativeEvent.contentOffset.x; measure(); }}
        onLayout={(event) => { at.current.view = event.nativeEvent.layout.width; settle(); }} onContentSizeChange={(width) => { at.current.full = width; settle(); }}
        contentContainerStyle={{ flexGrow: 1, flexDirection: "row-reverse", gap: 8, paddingHorizontal: side, paddingVertical: 2 }}>{children}</ScrollView>
      {more.left && edge("left")}
      {more.right && edge("right")}
    </View>
  );
}

export function PeriodChips({ value, disabled }: { value: PeriodState; disabled?: boolean }) {
  const custom = value.period === "custom";
  return (
    <>
      <ChipLine label="الفترة" role="radiogroup">
        {names.map(([key, label, name]) => <Chip key={key} role="radio" label={label} name={name} on={value.period === key} disabled={disabled} onPress={() => value.set(key)} />)}
        <Chip role="radio" testID={custom ? "range-edit" : "range-open"} icon="calendar" label={custom ? value.words : "غيرها"} name={custom ? "فترة مخصصة، " + value.words : "فترة مخصصة"} on={custom} disabled={disabled} onPress={() => value.pick(true)} />
      </ChipLine>
      {value.picking && <RangeWindow today={value.today} initial={value.span} onClose={() => value.pick(false)} onApply={value.choose} />}
    </>
  );
}

const weekHead = ["س", "ح", "ن", "ث", "ر", "خ", "ج"], CELL = `${100 / 7}%` as const;
export function RangeWindow({ today, initial, onApply, onClose }: { today: string; initial: Span; onApply: (span: Span) => void; onClose: () => void }) {
  const c = useLeaf(), [month, setMonth] = useState(initial.to.slice(0, 7)), [chosen, choose] = useState<{ from: string | null; to: string | null }>(initial);
  const { from, to } = chosen, end = to ?? from, [y, m] = month.split("-").map(Number), last = month >= today.slice(0, 7);
  return (
    <MoneyWindow title="اختر فترة" detail={from ? (end === from ? `${weekday(from)} ${dayDate(from)}` : `من ${weekday(from)} ${dayDate(from)} إلى ${weekday(end!)} ${dayDate(end!)}`) : "يوم واحد، أو أول يوم وآخر يوم"} onClose={onClose}
      footer={<LeafButton testID="range-apply" label={from ? `اعرض ${countAr(spanDays(from, end!), DAYS)}` : "اختر يوم البداية"} soft={!from} onPress={() => { if (from) onApply({ from, to: end! }); }} />}>
      <View accessibilityRole="radiogroup" accessibilityLabel="فترات جاهزة" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {quickRanges(today).map((q) => <Chip key={q.label} role="radio" label={q.label} on={from === q.from && end === q.to} onPress={() => { choose({ from: q.from, to: q.to }); setMonth(q.to.slice(0, 7)); }} />)}
      </View>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, marginTop: 14 }}>
        <RoundButton icon="back" label="الشهر السابق" onPress={() => setMonth(monthAfter(month, -1))} />
        <L accessibilityRole="header" center size={17} weight={700} style={{ flex: 1 }}>{monthNames[m - 1]} {y}</L>
        <View style={{ transform: [{ scaleX: -1 }] }}><RoundButton icon="back" label="الشهر التالي" disabled={last} onPress={() => setMonth(monthAfter(month, 1))} /></View>
      </View>
      <View accessible={false} style={{ flexDirection: "row-reverse" }}>{weekHead.map((d) => <L key={d} center size={13} color={c.muted} style={{ width: CELL }}>{d}</L>)}</View>
      <View testID="range-calendar" style={{ flexDirection: "row-reverse", flexWrap: "wrap" }}>
        {calendarOf(month).map((d, i) => {
          if (!d) return <View key={"x" + i} style={{ width: CELL, height: 48 }} />;
          const future = d > today, one = from === end, first = d === from, final = d === end, inside = !!from && !!end && d > from && d < end, edge = first || final;
          return (
            <Pressable key={d} testID={"range-day-" + d} accessibilityRole="button" accessibilityLabel={`${weekday(d)} ${dayDate(d)}`} aria-selected={edge || inside} accessibilityState={{ selected: edge || inside, disabled: future }} disabled={future}
              onPress={() => choose(pickDay(chosen, d))} style={{ width: CELL, height: 48, paddingVertical: 2 }}>
              {({ pressed }) => (
                <View style={[{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: edge ? c.action : inside ? c.tint : pressed ? c.wash : "transparent", opacity: future ? 0.35 : 1 },
                  edge && (one ? leaf("chip") : first ? { borderTopRightRadius: 18, borderBottomRightRadius: 18 } : { borderTopLeftRadius: 18, borderBottomLeftRadius: 6 })]}>
                  <L center size={16} weight={edge || d === today ? 700 : 400} color={edge ? "#FFFFFF" : d === today ? c.primary : c.text} style={{ lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{Number(d.slice(8))}</L>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      <L size={13} color={c.muted} style={{ marginTop: 8 }}>لا تواريخ بعد اليوم. أطول فترة سنة.</L>
    </MoneyWindow>
  );
}
