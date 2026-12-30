// A period chosen on a calendar instead of typed dates: one press is its first day, the next its last (domain/goods).
import React, { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { L, RoundButton, leaf, useLeaf, useLetters, onFill } from "@naturecare/ui";
import { dayName, monthDays, monthName, pickDay, shiftMonth } from "../domain/goods";

const WEEK = ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"], SHORT = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];
export function RangeCalendar({ from, to, last, onChange }: { from: string; to: string; /** No day after it can be chosen. */ last: string; onChange: (days: { from: string; to: string }) => void }) {
  const c = useLeaf(), { width } = useWindowDimensions(), week = width / useLetters() < 340 ? SHORT : WEEK, [month, setMonth] = useState((to || from || last).slice(0, 7)), days = monthDays(month), final = month >= last.slice(0, 7);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }}>
        <RoundButton icon="back" label="الشهر السابق" onPress={() => setMonth(shiftMonth(month, -1))} />
        <L weight={700} accessibilityLiveRegion="polite">{monthName(month)}</L>
        <RoundButton icon="leftArrow" label="الشهر التالي" disabled={final} onPress={() => setMonth(shiftMonth(month, 1))} />
      </View>
      <View style={{ flexDirection: "row-reverse" }}>{week.map((name) => <View key={name} style={{ flex: 1, alignItems: "center" }}><L center size={12} color={c.muted} numberOfLines={1}>{name}</L></View>)}</View>
      {Array.from({ length: days.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: "row-reverse" }}>
          {days.slice(w * 7, w * 7 + 7).map((day, i) => {
            if (!day) return <View key={i} style={{ flex: 1 }} />;
            const edge = day === from || day === to, within = !!from && !!to && day > from && day < to, off = day > last;
            return (
              <Pressable key={day} accessibilityRole="button" accessibilityLabel={dayName(day)} accessibilityState={{ selected: edge || within, disabled: off }} disabled={off} onPress={() => onChange(pickDay({ from, to }, day))}
                style={({ pressed }) => [{ flex: 1, height: 48, alignItems: "center", justifyContent: "center", backgroundColor: edge ? c.action : within ? c.tint : pressed ? c.pressed : "transparent", opacity: off ? 0.35 : 1 }, edge ? leaf("tile") : null]}>
                <L center weight={edge ? 700 : 400} color={edge ? onFill : c.text}>{Number(day.slice(8))}</L>
              </Pressable>
            );
          })}
        </View>
      ))}
      <L size={13} color={c.muted} accessibilityLiveRegion="polite">{!from ? "المس أول يوم، ثم آخر يوم." : !to ? `من ${dayName(from)}. المس آخر يوم.` : from === to ? dayName(from) : `من ${dayName(from)} إلى ${dayName(to)}`}</L>
    </View>
  );
}
