import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronLeft, type LucideIcon } from "lucide-react-native";
import { MotionIcon } from "../../design/MotionIcon";
import { Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { rtlRow } from "./controls";

export function TaskAction({ title, body, icon, onPress }: { title: string; body: string; icon: LucideIcon; onPress: () => void }) {
  const color = usePalette(), styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}، ${body}`} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.pressed]}>{({ pressed }) => <>
      <View style={styles.icon}><MotionIcon icon={icon} pressed={pressed} size={22} color={color.brand} /></View>
      <View style={styles.text}><Txt kind="small" style={styles.bold}>{title}</Txt><Txt kind="caption" tone="soft">{body}</Txt></View>
      <ChevronLeft size={18} color={color.brand} />
    </>}</Pressable>;
}
const useStyles = themedStyles((color, corners) => StyleSheet.create({
  row: { ...rtlRow, minHeight: touch, gap: space.sm, padding: space.sm, borderRadius: corners.md, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  icon: { width: 40, height: 40, borderRadius: corners.md, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0 }, bold: { fontFamily: font.bold }, pressed: { backgroundColor: color.brandSoft },
}));
