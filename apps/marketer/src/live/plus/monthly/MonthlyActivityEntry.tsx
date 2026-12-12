import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { CalendarDays, ChevronLeft } from "lucide-react-native";
import { MotionIcon } from "../../../design/MotionIcon";
import { Txt } from "../../../design/kit";
import { themedStyles, usePalette } from "../../../design/Theme";
import { shadow, space } from "../../../design/tokens";

// Keep the Plus entrance small; the mission and scratch renderer load when opened.
export function MonthlyActivityEntry({ onPress }: { onPress: () => void }) {
  const s = useStyles();
  const c = usePalette();
  return <Pressable testID="monthly-activity-entry" accessibilityRole="button" accessibilityLabel="النشاط الشهري"
    onPress={onPress} style={({ pressed }) => [s.entry, pressed && s.pressed]}>
      {({pressed}) => <>
      <View style={s.entryMark}><MotionIcon icon={CalendarDays} pressed={pressed} size={23} color={c.goldInk} aria-hidden /></View>
      <View style={s.flex}><Txt kind="heading" tone="onHero">النشاط الشهري</Txt><Txt kind="small" tone="onHero">أنجزي المهمات واكشفي جائزتكِ</Txt></View>
      <ChevronLeft size={20} color={c.heroAccent} aria-hidden />
    </>}
  </Pressable>;
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  entry: { ...shadow.card, flexDirection: "row-reverse", alignItems: "center", gap: space.md, padding: space.md,
    backgroundColor: c.heroFrom, borderRadius: corners.lg },
  entryMark: { width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: c.goldSoft, borderRadius: corners.md },
  pressed: { opacity: 0.83 },
  flex: { flex: 1 },
}));
