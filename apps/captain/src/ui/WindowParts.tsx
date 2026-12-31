// What the windows over one order share: whose order it is, a save that says how it ended, a missing field that is led to, a line of choices,
// and a time that is chosen the same way everywhere.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ScrollView, View, type LayoutChangeEvent } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Chip, Ground, L, LeafButton, LeafIcon, Note, Quantity, RoundButton, Squeeze, alpha, isBig, leaf, sizeWithin, useLeaf, useLetters, usePageWidth, widthOf, type ButtonKind } from "@naturecare/ui";
import { damascusDay, dayLabel, shiftDay } from "../domain/operations34";
import { dayChips, monthOf, otherHalf, pickAt, sayTime, startPick, turnHour, turnMinute, type Pick } from "../domain/pick-time";
import type { Order } from "../domain/types";
import { Sheet } from "./Sheet";
import { useTick } from "./tick";

/** Under the name of every window: the customer and the number of the order. */
export const who = (o: { customer_name?: string | null; order_no: Order["order_no"] }) => [o.customer_name?.trim(), `الطلب ${o.order_no}`].filter(Boolean).join("، ");

export type Saving = { /** The act that runs now. */ run: string; done: string; error: string; go: (key: string, work: () => Promise<unknown>) => Promise<boolean>; clear: () => void };
/** One act at a time: it runs, then it is done or the window says why not. A second press while it runs does nothing. */
export function useSave(): Saving {
  const tick = useTick(), flight = useRef(false), alive = useRef(true), [state, set] = useState({ run: "", done: "", error: "" });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const go = async (key: string, work: () => Promise<unknown>) => {
    if (flight.current) return false;
    flight.current = true;
    set({ run: key, done: "", error: "" });
    try {
      await work();
      if (alive.current) { tick("success"); set({ run: "", done: key, error: "" }); setTimeout(() => { flight.current = false; if (alive.current) set((s) => (s.done === key ? { ...s, done: "" } : s)); }, 1400); }
      return true;
    } catch (e) {
      flight.current = false;
      const error = (e as Error)?.message || "تعذّر الحفظ. أعد المحاولة.";
      if (alive.current) { set({ run: "", done: "", error }); AccessibilityInfo.announceForAccessibility(error); }
      return false;
    }
  };
  return { ...state, go, clear: () => set((s) => (s.error ? { ...s, error: "" } : s)) };
}
/** A window that closes itself goes the way it came: `ref` for the Sheet, `shut` for the button. */
export function useShut() {
  const ref = useRef<(() => void) | null>(null);
  return { ref, shut: () => ref.current?.() };
}
/** Closes the window a moment after its button has said «done». */
export const afterDone = (work: () => void) => { setTimeout(work, 650); };

export function SaveButton({ save, id, label, doneLabel = "تم", icon, kind, act, soft, onMissing, disabled, hint, testID, name }: {
  save: Saving; id: string; label: string; doneLabel?: string; icon?: string; kind?: ButtonKind; act: () => Promise<unknown>; /** Something is missing: pressing leads to it. */ soft?: boolean; onMissing?: () => void; disabled?: boolean; hint?: string; testID?: string; name?: string;
}) {
  const done = save.done === id, other = !!(save.run || save.done) && save.run !== id && !done;
  return <LeafButton testID={testID} kind={kind} name={done ? undefined : name} hint={hint} label={done ? doneLabel : label} icon={done ? "check" : icon} soft={soft && !done} busy={save.run === id} disabled={other || disabled} onPress={() => { if (done) return; if (soft) { if (onMissing) onMissing(); else AccessibilityInfo.announceForAccessibility(label); } else void save.go(id, act); }} />;
}
export const SaveError = ({ children }: { children?: string }) => (children ? <Note icon="info" tone="bad" alert>{children}</Note> : null);
/** The foot of a window: what went wrong, the main button, and what else. */
export const Foot = ({ error, children }: { error?: string; children: React.ReactNode }) => <View style={{ gap: 8 }}><SaveError>{error}</SaveError>{children}</View>;

/** Where each part of the window stands, so that the pale button can take him to what is missing. */
export function useSpots() {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null), at = useRef<Record<string, number>>({}), tick = useTick();
  return {
    scroll,
    spot: (key: string) => (event: LayoutChangeEvent) => { at.current[key] = event.nativeEvent.layout.y; },
    lead: (key: string, say?: string) => { tick(); scroll.current?.scrollTo({ y: Math.max(0, (at.current[key] ?? 0) - 12), animated: true }); if (say) AccessibilityInfo.announceForAccessibility(say); },
  };
}

/** Said at the head of a window whose act needs the server while there is none. */
export const ReadOnly = ({ children = "بلا اتصال: تقرأ وتكتب هنا، والحفظ ينتظر عودته." }: { children?: string }) => <Note icon="unavailable" tone="warn">{children}</Note>;

/** The name of a part of a window, over its choices or its field. */
export function Part({ title, end, children, onLayout, testID }: { title?: string; end?: React.ReactNode; children: React.ReactNode; onLayout?: (event: LayoutChangeEvent) => void; testID?: string }) {
  return <View onLayout={onLayout} testID={testID} style={{ marginTop: 4 }}>
    {!!title && <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 }}><L weight={700} accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</L>{end}</View>}
    {children}
  </View>;
}
export type Choice = { key: string; label: string; disabled?: boolean; hint?: string; testID?: string };
/** Choices beside each other; the chosen one is filled. */
export function Choices({ items, value, onChange, label, role = "radio", disabled }: { items: (Choice | false | null | undefined)[]; value: string | null; onChange: (key: string) => void; label: string; role?: "radio" | "button"; disabled?: boolean }) {
  const tick = useTick();
  return <View accessibilityRole={role === "radio" ? "radiogroup" : undefined} accessibilityLabel={label} style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
    {(items.filter(Boolean) as Choice[]).map((c) => <Chip key={c.key} role={role} testID={c.testID} label={c.label} name={c.hint ? `${c.label}، ${c.hint}` : undefined} on={value === c.key} disabled={disabled || c.disabled} onPress={() => { tick(); onChange(c.key); }} />)}
  </View>;
}

/** What the choice comes to, said under it: «نذكّرك: اليوم 4:45 م». */
export const Said = ({ word, at, now, testID }: { word: string; at: Date; now?: number; testID?: string }) => <L weight={700} accessibilityLiveRegion="polite" testID={testID} style={{ marginTop: 10 }}>{`${word}: ${sayTime(at, now)}`}</L>;

/** The days beside each other, from today at the right; the chosen one is always in sight, and what runs on fades out. */
function DayStrip({ items, day, onDay, more }: { items: { day: number; label: string }[]; day: number; onDay: (day: number) => void; more?: string }) {
  const c = useLeaf(), scroll = useRef<React.ComponentRef<typeof ScrollView>>(null), view = useRef(0), full = useRef(0), offset = useRef(0), boxes = useRef<Record<number, { x: number; width: number }>>({}), [rest, setRest] = useState(false);
  const measure = () => { const past = full.current - view.current > 4 && offset.current > 4; setRest((was) => (was === past ? was : past)); };
  useEffect(() => {
    const box = boxes.current[day];
    if (!box || full.current <= view.current) return;
    const from = offset.current, to = Math.max(0, Math.min(full.current - view.current, box.x < from + 40 ? box.x - 46 : box.x + box.width > from + view.current - 8 ? box.x + box.width - view.current + 16 : from));
    if (to !== from) scroll.current?.scrollTo({ x: to, animated: true });
  }, [day]);
  const chip = (key: number, label: string, on: boolean) => <View key={key} onLayout={(event) => { boxes.current[key] = event.nativeEvent.layout; }}><Chip role="radio" label={label} on={on} onPress={() => onDay(key)} /></View>;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="اليوم" style={{ flex: 1, minWidth: 0 }}>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" scrollEventThrottle={32}
        onScroll={(event) => { offset.current = event.nativeEvent.contentOffset.x; measure(); }} onLayout={(event) => { view.current = event.nativeEvent.layout.width; measure(); }}
        onContentSizeChange={(width) => { const first = !full.current; full.current = width; if (first && width > view.current) { scroll.current?.scrollToEnd({ animated: false }); offset.current = width - view.current; } measure(); }}
        contentContainerStyle={{ flexGrow: 1, flexDirection: "row-reverse", gap: 8 }}>
        {items.map((d) => chip(d.day, d.label, day === d.day))}
        {!!more && chip(day, more, true)}
      </ScrollView>
      {rest && <LinearGradient pointerEvents="none" colors={[c.bg, alpha(c.bg, 0)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 26 }} />}
    </View>
  );
}

/** A day, an hour, and minutes by fives. `far` adds the month itself, for a day beyond the strip. */
export function TimePicker({ value, onChange, days = 1, far, label, testID }: { value: Date; onChange: (at: Date) => void; days?: number; far?: number; label: string; testID?: string }) {
  const tick = useTick(), [now] = useState(() => Date.now()), [month, setMonth] = useState(-1);
  const pick = startPick(now, value), hour = pick.hour % 12 || 12, half = pick.hour < 12 ? "صباحاً" : "مساءً";
  const set = (next: Pick) => { tick(); onChange(pickAt(next, now)); };
  return (
    <View testID={testID} accessibilityLabel={label} style={{ marginTop: 12, gap: 12 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
        <DayStrip items={days === 1 ? [{ day: pick.day, label: dayLabel(value, now) }] : dayChips(now, days)} day={pick.day} onDay={(day) => set({ ...pick, day })} more={days > 1 && pick.day >= days ? dayLabel(value, now) : undefined} />
        {!!far && <RoundButton box icon="calendar" on={month >= 0} label={month >= 0 ? "أغلق التقويم" : "تاريخ أبعد"} onPress={() => setMonth(month >= 0 ? -1 : 0)} />}
      </View>
      {!!far && month >= 0 && <Month now={now} ahead={month} most={far} day={pick.day} onAhead={setMonth} onDay={(day) => set({ ...pick, day })} />}
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <L style={{ flexGrow: 1 }}>الساعة</L>
        <Quantity label="الساعة" value={hour} min={-1} onChange={(n) => set(turnHour(pick, n > hour ? 1 : -1))} />
        <Quantity label="الدقائق" value={pick.minute} shown={String(pick.minute).padStart(2, "0")} min={-1} onChange={(n) => set(turnMinute(pick, n > pick.minute ? 1 : -1))} />
        <Chip label={half} name={`${half}، غيّره`} onPress={() => set(otherHalf(pick))} />
      </View>
    </View>
  );
}
function Month({ now, ahead, most, day, onAhead, onDay }: { now: number; ahead: number; most: number; day: number; onAhead: (ahead: number) => void; onDay: (day: number) => void }) {
  const c = useLeaf(), big = isBig(useLetters()), it = monthOf(now, ahead, most), today = damascusDay(now), cell = { width: `${100 / 7}%` as const, height: big ? 52 : 46, alignItems: "center" as const, justifyContent: "center" as const };
  return (
    <Ground style={{ padding: 10 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }}>
        <RoundButton icon="back" label="الشهر السابق" disabled={!it.less} onPress={() => onAhead(ahead - 1)} />
        <L weight={700}>{it.title}</L>
        <RoundButton icon="leftArrow" label="الشهر التالي" disabled={!it.more} onPress={() => onAhead(ahead + 1)} />
      </View>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", marginTop: 4 }}>
        {["س", "ح", "ن", "ث", "ر", "خ", "ج"].map((d) => <View key={d} style={{ ...cell, height: 28 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><L size={13} color={c.muted}>{d}</L></View>)}
        {Array.from({ length: it.blanks }, (_, i) => <View key={"b" + i} style={cell} />)}
        {it.days.map((d) => (
          <Squeeze key={d.n} disabled={d.off} onPress={() => onDay(d.day)} accessibilityRole="radio" aria-checked={d.day === day} accessibilityState={{ checked: d.day === day, disabled: d.off }} accessibilityLabel={shiftDay(today, d.day)} style={cell}
            face={[{ width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: d.day === day ? c.action : "transparent" }, leaf("key")]}>
            <L weight={d.day === day ? 700 : 600} color={d.day === day ? "#FFFFFF" : d.off ? c.muted : c.text} style={{ opacity: d.off ? 0.5 : 1 }}>{d.n}</L>
          </Squeeze>
        ))}
      </View>
    </Ground>
  );
}

/** An amount that was, and what it becomes, beside each other with the way between them. */
export function Became({ was, now, children, testID }: { was: { label: string; value: string }; now: { label: string; value: string }; children?: string; testID?: string }) {
  // Both amounts stand whole, in one size, beside each other: in a floating window as on the narrowest phone.
  const c = useLeaf(), letters = useLetters(), room = (Math.min(usePageWidth(), 516) - 32 - 39) / 2 - 2, size = sizeWithin(Math.max(widthOf(was.value), widthOf(now.value)), room, 23, letters);
  const side = (it: { label: string; value: string }, strong?: boolean) => (
    <View accessible accessibilityLabel={`${it.label} ${it.value}`} style={{ flex: 1, minWidth: 0, alignItems: "center" }}>
      <L center size={15} color={c.muted}>{it.label}</L>
      <L center size={strong ? size : Math.min(size, 21)} weight={strong ? 800 : 700} numberOfLines={1} style={{ lineHeight: undefined }}>{it.value}</L>
    </View>
  );
  return (
    <Ground testID={testID} style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>{side(was)}<LeafIcon name="leftArrow" size={19} color={c.muted} />{side(now, true)}</View>
      {!!children && <L center size={14} color={c.muted} style={{ marginTop: 8 }}>{children}</L>}
    </Ground>
  );
}

/** A window whose order is no longer what it was opened for: it says so, and changes nothing. */
export function GoneSheet({ title = "تغيّر الطلب", detail, children, onClose }: { title?: string; detail?: string; children: string; onClose: () => void }) {
  const { ref, shut } = useShut();
  return <Sheet title={title} detail={detail} onClose={onClose} closeRef={ref} footer={<LeafButton kind="second" label="حسناً" onPress={shut} />}><Note icon="info" tone="warn">{children}</Note></Sheet>;
}
