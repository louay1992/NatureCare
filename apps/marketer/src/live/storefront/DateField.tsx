import React, { useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { Button, Txt } from "../../design/kit";
import { font, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { damascusDay, monthDays, moveMonth, parseDay } from "./calendar";
import { IconButton, rtlRow, Sheet } from "./controls";

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const color = usePalette(), styles = useStyles();
  const [open, setOpen] = useState(false), [month, setMonth] = useState(() => (value || damascusDay()).slice(0, 7));
  // A day picked (or «اليوم», «مسح التاريخ») closes the sheet with its own exit, as ✕, the scrim and Back do; the new day
  // is already lit while it leaves. onClose forgets it afterwards.
  const sheet = useRef<(() => void) | null>(null);
  const pick = (day: string) => { onChange(day); sheet.current?.(); };
  const display = value && parseDay(value) ? new Intl.DateTimeFormat("ar-SY", { dateStyle: "medium", timeZone: "UTC" }).format(parseDay(value)!) : "كل التواريخ";
  const monthLabel = new Intl.DateTimeFormat("ar-SY", { month: "long", year: "numeric", timeZone: "UTC" }).format(parseDay(month + "-01")!);
  return <View style={styles.group}>
    <Txt kind="small" tone="soft">{label}</Txt>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: display }} accessibilityState={{ expanded: open }}
      style={({ pressed }) => [styles.field, pressed && styles.pressed]} onPress={() => { setMonth((value || damascusDay()).slice(0, 7)); setOpen(true); }}>
      <CalendarDays size={19} color={color.brand} aria-hidden /><Txt kind="small" style={styles.flex}>{display}</Txt>
    </Pressable>
    {open && <Sheet title={label} closeRef={sheet} onClose={() => setOpen(false)}>
      <View style={styles.month}>
        <IconButton icon={ChevronRight} label="الشهر السابق" onPress={() => setMonth(moveMonth(month, -1))} />
        <Txt kind="heading" accessibilityRole="header" style={styles.flex}>{monthLabel}</Txt>
        <IconButton icon={ChevronLeft} label="الشهر التالي" onPress={() => setMonth(moveMonth(month, 1))} />
      </View>
      <View style={styles.grid}>
        {["س", "ح", "ن", "ث", "ر", "خ", "ج"].map((day, i) => <View key={i} style={styles.day}><Txt kind="caption" tone="soft">{day}</Txt></View>)}
        {monthDays(month).map((day) => <Pressable key={day.key} accessibilityRole="radio" accessibilityLabel={new Intl.DateTimeFormat("ar-SY", { dateStyle: "full", timeZone: "UTC" }).format(parseDay(day.key)!)}
          accessibilityState={{ checked: value === day.key }} style={({ pressed }) => [styles.day, value === day.key && styles.selected, pressed && styles.pressed]}
          onPress={() => pick(day.key)}>
          <Txt kind="small" tone={value === day.key ? "onBrand" : day.current ? "ink" : "faint"} style={value === day.key && styles.bold}>{day.day}</Txt>
        </Pressable>)}
      </View>
      <Button title="اليوم" variant="secondary" onPress={() => pick(damascusDay())} />
      <Button title="مسح التاريخ" variant="ghost" onPress={() => pick("")} />
    </Sheet>}
  </View>;
}
const useStyles = themedStyles((color, corners) => StyleSheet.create({
  group: { gap: space.xs }, flex: { flex: 1, minWidth: 0 }, bold: { fontFamily: font.bold }, pressed: { opacity: 0.65 },
  field: { ...rtlRow, gap: space.sm, padding: space.md, minHeight: touch + space.sm, borderWidth: 1, borderColor: color.fieldLine, borderRadius: corners.md, backgroundColor: color.surface },
  month: { ...rtlRow, gap: space.sm }, grid: { flexDirection: "row-reverse", flexWrap: "wrap", marginHorizontal: -space.sm },
  day: { width: "14.2857%", minHeight: touch, alignItems: "center", justifyContent: "center", borderRadius: corners.sm },
  selected: { backgroundColor: color.brand },
}));
