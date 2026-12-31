// One atomic edit per appointment. The form only sees confirmed, compatible dates.
import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { CalendarDays, CalendarClock, ChevronLeft, ChevronRight, Clock3, Flag, LockKeyhole, Moon, Play, Sun } from "lucide-react-native";
import { Button, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { monthDays, moveMonth, parseDay } from "../storefront/calendar";
import { IconButton, rtlRow, Sheet } from "../storefront/controls";
import { serverNow, useStacked } from "./ChallengeParts";
import {
  appointment, chooseAppointment, clockText, damascusDayOf, damascusHourOf, damascusMoment, dayText, hoursOn, hourWindow,
  scheduleProblem, type DateSlot, type HourWindow, type Schedule,
} from "./challengeSchedule";

const currentTime = (now: number) => Math.max(now, serverNow(Date.now()));
const titles = { start: "بداية الاحتساب", join: "إغلاق الانضمام", end: "نهاية التحدّي" };
const icons = { start: Play, join: LockKeyhole, end: Flag };
const slots: DateSlot[] = ["start", "join", "end"];
type Picker = { slot: DateSlot; part: "day" | "hour" };
type Props = { draft: Schedule; maxDays: number; now: number; disabled: boolean; onChange: (value: Schedule) => void };

function duration(ms: number) {
  const d = Math.floor(ms / 86400000), h = Math.floor(ms / 3600000) % 24, m = Math.floor(ms / 60000) % 60;
  const days = d === 1 ? "يوم" : d === 2 ? "يومان" : d <= 10 ? `${d} أيام` : `${d} يوماً`;
  const hours = h === 1 ? "ساعة" : h === 2 ? "ساعتان" : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
  return [d && days, h && hours, m && `${m} دقيقة`].filter(Boolean).join(" و");
}

export function ChallengeScheduleFields(props: Props) {
  const { draft, maxDays, now, disabled } = props;
  const [picker, setPicker] = useState<Picker | null>(null);
  const c = usePalette(), s = useStyles(), stacked = useStacked();
  const start = Date.parse(appointment(draft, "start")), end = Date.parse(appointment(draft, "end"));
  const early = Date.parse(appointment(draft, "join")) < start;
  const issue = scheduleProblem(draft, now, maxDays);
  const range = picker && hourWindow(draft, picker.slot, now, maxDays);
  const labels = {
    start: "لكل مسوّقة من هذا الموعد أو لحظة انضمامها، أيهما أحدث.",
    join: early ? "تسجيل مسبق فقط. يُغلق الانضمام قبل بدء الاحتساب." : "يمكن الانضمام حتى هذا الموعد، بحدّ أقصى منتصف المدة.",
    end: "تُحتسب الطلبات المُنشأة والمسلّمة حتى النهاية أو بلوغ الهدف، أيهما أسبق.",
  };
  return (
    <View testID="challenge-schedule" style={s.card}>
      <View style={s.hero}>
        <CalendarClock size={23} color={c.heroAccent} aria-hidden />
        <View style={s.flex}>
          <Txt tone="onHero" style={s.bold} accessibilityRole="header">مواعيد التحدّي</Txt>
          <Txt kind="small" style={{ color: c.heroMuted }}>بتوقيت دمشق{!issue && `  ·  المدة ${duration(end - start)}`}</Txt>
        </View>
      </View>
      {!!issue && <Txt kind="small" tone="danger" accessibilityRole="alert" style={s.warning}>{issue}</Txt>}
      {(early ? ["join", "start", "end"] as const : slots).map((slot) => {
        const Icon = icons[slot];
        const locked = disabled || !hourWindow(draft, slot, now, maxDays);
        const iso = appointment(draft, slot);
        const day = dayText(draft[`${slot}Day`]) || "اختاري اليوم";
        const hour = iso ? clockText(damascusHourOf(iso), new Date(iso).getUTCMinutes()) : "اختاري الساعة";
        return (
          <View key={slot} style={s.block}>
            <View style={s.row}>
              <Icon size={18} color={slot === "join" ? c.goldInk : c.brand} aria-hidden />
              <Txt style={[s.flex, s.bold]} tone={slot === "join" ? "gold" : "brand"}>{titles[slot]}</Txt>
            </View>
            <View style={stacked ? s.stack : s.row}>
              {(["day", "hour"] as const).map((part) => {
                const isDay = part === "day";
                const Mark = isDay ? CalendarDays : Clock3;
                const text = isDay ? day : hour;
                return (
                  <Pressable key={part} disabled={locked} accessibilityRole="button"
                    accessibilityLabel={`${isDay ? "يوم" : "ساعة"} ${titles[slot]}`} accessibilityValue={{ text }}
                    accessibilityState={{ disabled: locked, expanded: picker?.slot === slot && picker.part === part }}
                    onPress={() => setPicker({ slot, part })}
                    style={({ pressed }) => [s.field, !stacked && (isDay ? s.day : s.time), locked && s.locked, pressed && s.pressed]}>
                    <Mark size={17} color={c.brand} aria-hidden />
                    <Txt kind="small" numeric style={[s.flex, s.bold]}>{text}</Txt>
                  </Pressable>
                );
              })}
            </View>
            <Txt kind="caption" tone="soft">{labels[slot]}</Txt>
          </View>
        );
      })}
      {!!picker && !!range && <AppointmentPicker {...props} picker={picker} range={range} onClose={() => setPicker(null)} />}
    </View>
  );
}

const dateAt = (t: number) => damascusDayOf(new Date(t).toISOString());
const monthName = new Intl.DateTimeFormat("ar-SY-u-nu-latn", { month: "long", year: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("ar-SY", { weekday: "long", timeZone: "UTC" });

function AppointmentPicker({ draft, maxDays, now, disabled, picker, range, onClose, onChange }: Props & { picker: Picker; range: HourWindow; onClose: () => void }) {
  const { slot } = picker;
  const s = useStyles(), c = usePalette(), stacked = useStacked();
  const close = useRef<(() => void) | null>(null);
  const first = dateAt(range.first), last = dateAt(range.last);
  const initialDay = draft[`${slot}Day`];
  const [part, setPart] = useState(picker.part);
  const [day, setDay] = useState(() => hoursOn(initialDay, range).length ? initialDay : first);
  const [month, setMonth] = useState(() => day.slice(0, 7));
  const options = hoursOn(day, range);
  const [hour, setHour] = useState(() => options.includes(draft[`${slot}Hour`]) ? draft[`${slot}Hour`] : options[0]);
  const [error, setError] = useState(false);
  const title = titles[slot];
  const previous = month <= first.slice(0, 7), next = month >= last.slice(0, 7);
  // Keep the boundary days visibly disabled without making her scroll through a month of impossible choices.
  const days = monthDays(month).filter((d) => d.current);
  const from = Math.max(0, days.findIndex((d) => d.key >= first) - 2);
  const until = days.findIndex((d) => d.key > last);
  const step = (value: Picker["part"]) => { setError(false); setPart(value); };
  const pickDate = (key: string) => {
    const allowed = hoursOn(key, range);
    if (!allowed.length) return;
    setDay(key);
    setHour(Math.min(allowed[allowed.length - 1], Math.max(allowed[0], hour)));
    step("hour");
  };
  const preview = chooseAppointment(draft, slot, day, hour, now, maxDays);
  const linked = preview ? slots.filter((k) => k !== slot && appointment(preview, k) !== appointment(draft, k)) : [];
  const save = () => {
    // The hour could have passed while this sheet was open.
    const changed = chooseAppointment(draft, slot, day, hour, currentTime(now), maxDays);
    if (!changed || !preview || slots.some((k) => appointment(changed, k) !== appointment(preview, k))) { setError(true); return; }
    onChange(changed);
    close.current?.();
  };
  const rule = slot === "start" ? "اختاري بداية قادمة. تنتقل النهاية وإغلاق الانضمام معها للحفاظ على المدة."
    : slot === "end" ? `اختاري نهاية بعد البداية ضمن ${maxDays} يوماً. آخر موعد متاح هو ${dayText(last)} · ${clockText(damascusHourOf(new Date(range.last).toISOString()))}.`
      : `يمكن إغلاق التسجيل قبل البداية أو بعدها. آخر ساعة متاحة هي ${damascusMoment(new Date(range.last).toISOString())}.`;
  return (
    <Sheet title={`${part === "day" ? "يوم" : "ساعة"} ${title}`} onClose={onClose} closeRef={close} focusKey={part} resetStepScroll
      holdClose={(via) => { if (via !== "back" || part !== "hour" || picker.part !== "day") return false; step("day"); return true; }}
      footer={part === "hour" ? <Button title="تثبيت الموعد" disabled={!preview || disabled} onPress={() => save()} /> : undefined}>
      <Txt kind="small" tone="soft">{rule}</Txt>
      {part === "day" ? (
        <>
          <View style={s.row}>
            <IconButton icon={ChevronRight} label="الشهر السابق" disabled={previous} onPress={() => setMonth(moveMonth(month, -1))} />
            <Txt kind="heading" accessibilityRole="header" accessibilityLiveRegion="polite" style={[s.flex, s.center]}>{monthName.format(parseDay(month + "-01")!)}</Txt>
            <IconButton icon={ChevronLeft} label="الشهر التالي" disabled={next} onPress={() => setMonth(moveMonth(month, 1))} />
          </View>
          <View style={s.grid} accessibilityRole="radiogroup" accessibilityLabel={`يوم ${title}`}>
            {days.slice(from, until < 0 ? undefined : until + 2).map((d) => {
              const blocked = d.key < first || d.key > last, selected = d.key === day && !blocked;
              return (
                <Pressable key={d.key} accessibilityRole="radio" accessibilityLabel={dayText(d.key)} disabled={blocked}
                  accessibilityState={{ checked: selected, disabled: blocked }} aria-checked={selected} onPress={() => pickDate(d.key)}
                  style={({ pressed }) => [s.choice, stacked && s.large, selected && s.selected, blocked && s.unavailable, pressed && s.pressed]}>
                  <Txt kind="small" tone={selected ? "onBrand" : "soft"} style={s.center}>{weekday.format(parseDay(d.key)!)}</Txt>
                  <Txt tone={selected ? "onBrand" : "ink"} style={[s.bold, blocked && s.strike]}>{d.day}</Txt>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel="تغيير اليوم" accessibilityValue={{ text: dayText(day) }}
            onPress={() => { setMonth(day.slice(0, 7)); step("day"); }} style={({ pressed }) => [s.field, pressed && s.pressed]}>
            <CalendarDays size={20} color={c.brand} aria-hidden />
            <Txt style={[s.flex, s.bold]}>{dayText(day)}</Txt>
            <ChevronLeft size={18} color={c.brand} aria-hidden />
          </Pressable>
          <View style={s.row} accessibilityRole="radiogroup" accessibilityLabel="فترة اليوم">
            {(["صباحاً", "ليلاً"] as const).map((label, index) => {
              const Mark = index ? Moon : Sun, offset = index * 12;
              const selected = Math.floor(hour / 12) === index;
              const allowed = options.filter((h) => Math.floor(h / 12) === index);
              const blocked = !allowed.length;
              return (
                <Pressable key={label} accessibilityRole="radio" accessibilityLabel={label} disabled={blocked}
                  accessibilityState={{ checked: selected, disabled: blocked }} aria-checked={selected}
                  onPress={() => { setError(false); setHour(allowed.includes(hour % 12 + offset) ? hour % 12 + offset : allowed[0]); }}
                  style={({ pressed }) => [s.period, selected && s.selected, blocked && s.unavailable, pressed && s.pressed]}>
                  <Mark size={18} color={selected ? c.onBrand : c.inkSoft} aria-hidden />
                  <Txt style={[s.bold, blocked && s.strike]} tone={selected ? "onBrand" : "ink"}>{label}</Txt>
                </Pressable>
              );
            })}
          </View>
          <Txt kind="caption" tone="soft">{hour >= 12 ? "من 12 ظهراً حتى 11 ليلاً" : "من 12 منتصف الليل حتى 11 صباحاً"} بتوقيت دمشق</Txt>
          <View style={s.grid} accessibilityRole="radiogroup" accessibilityLabel={`ساعة ${title}`}>
            {Array.from({ length: 12 }, (_, i) => {
              const value = i + (hour >= 12 ? 12 : 0), blocked = !options.includes(value), selected = !blocked && value === hour;
              return (
                <Pressable key={value} accessibilityRole="radio" accessibilityLabel={`الساعة ${clockText(value)}`} disabled={blocked}
                  accessibilityState={{ checked: selected, disabled: blocked }} aria-checked={selected} onPress={() => { setError(false); setHour(value); }}
                  style={({ pressed }) => [s.choice, stacked && s.large, selected && s.selected, blocked && s.unavailable, pressed && s.pressed]}>
                  <Txt numeric tone={selected ? "onBrand" : "ink"} style={[s.bold, blocked && s.strike]}>{`${i || 12}:00`}</Txt>
                </Pressable>
              );
            })}
          </View>
          <View style={s.preview} accessibilityLiveRegion="polite">
            {!preview || error ? <Txt kind="small" tone="danger">تغيّرت المواعيد المتاحة. اختاري موعداً جديداً.</Txt> : (
              <>
                <Txt kind="small" tone="brand" style={s.bold}>{`${title} · ${damascusMoment(appointment(preview, slot))}`}</Txt>
                {!!linked.length && <Txt kind="small" tone="soft">سيتغيّر مع هذا الموعد</Txt>}
                {linked.map((k) => <Txt key={k} kind="small">{`${titles[k]} · ${damascusMoment(appointment(preview, k))}`}</Txt>)}
                {slot === "join" && Date.parse(appointment(preview, "join")) < Date.parse(appointment(preview, "start")) &&
                  <Txt kind="small" tone="gold">تسجيل مسبق فقط. يُغلق الانضمام قبل بدء الاحتساب.</Txt>}
              </>
            )}
          </View>
        </>
      )}
    </Sheet>
  );
}

const useStyles = themedStyles((c, r) => StyleSheet.create({
  row: { ...rtlRow, gap: space.sm }, stack: { gap: space.sm },
  flex: { flex: 1, minWidth: 0 }, bold: { fontFamily: font.bold }, center: { textAlign: "center" },
  pressed: { opacity: 0.65 }, locked: { opacity: 0.6 }, strike: { textDecorationLine: "line-through" },
  card: { borderWidth: 1, borderColor: c.line, borderRadius: r.lg, overflow: "hidden", backgroundColor: c.surface },
  hero: { ...rtlRow, gap: space.md, backgroundColor: c.heroFrom, padding: space.lg },
  warning: { padding: space.md, backgroundColor: c.dangerSoft, fontFamily: font.bold },
  block: { padding: space.md, gap: space.sm, borderTopColor: c.line, borderTopWidth: 1 },
  field: { ...rtlRow, minHeight: touch, gap: space.sm, borderWidth: 1, borderColor: c.fieldLine, borderRadius: r.md, backgroundColor: c.ivory, padding: space.sm },
  day: { flex: 3, minWidth: 0 }, time: { flex: 2, minWidth: 0 },
  grid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  choice: { flexBasis: "22%", flexGrow: 1, minHeight: touch, padding: space.xs, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.fieldLine, backgroundColor: c.surface, borderRadius: r.md },
  large: { flexBasis: "29%" },
  period: { ...rtlRow, gap: space.sm, justifyContent: "center", flex: 1, minHeight: touch, flexWrap: "wrap", padding: space.xs, borderRadius: r.md, borderWidth: 1, borderColor: c.fieldLine },
  selected: { backgroundColor: c.brand, borderColor: c.brand },
  unavailable: { backgroundColor: c.surfaceAlt, borderColor: c.line, opacity: 0.55 },
  preview: { backgroundColor: c.brandSoft, padding: space.md, borderRadius: r.md, gap: space.xs },
}));
