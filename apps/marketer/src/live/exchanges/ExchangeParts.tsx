import React from "react";
import { Pressable, StyleSheet, View, type ViewProps } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowLeftRight, Check, Circle, Package, type LucideIcon } from "lucide-react-native";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { PumpCounter } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { usePalette, themedStyles } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";

export const useExchangeStyles = themedStyles((color) => StyleSheet.create({
  stack: { gap: space.md },
  section: { gap: space.sm },
  line: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
  comparison: { flexGrow: 1, flexBasis: 215, alignSelf: "stretch" },
  grow: { flexGrow: 1, flexBasis: 110 },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  option: { ...rtlRow, gap: space.sm, padding: space.md, minHeight: touch, backgroundColor: color.surface, borderWidth: 1, borderColor: color.lineStrong, borderRadius: radius.md },
  chosen: { borderColor: color.brand, backgroundColor: color.brandSoft },
  badge: { borderRadius: radius.pill, width: 36, height: 36, backgroundColor: color.ivory, alignItems: "center", justifyContent: "center" },
  thumbnail: { width: 44, height: 44, borderRadius: radius.sm },
  proof: { width: "100%", height: 158, borderRadius: radius.md, backgroundColor: color.surfaceAlt },
  well: { padding: space.md, borderRadius: radius.md, gap: space.sm, backgroundColor: color.surfaceAlt },
  hero: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  gold: { color: color.heroAccent },
  heroRow: { ...rtlRow, gap: space.md },
  step: { flex: 1, height: 4, backgroundColor: color.heroMuted, borderRadius: radius.pill, opacity: 0.26 },
  done: { backgroundColor: color.gold, opacity: 1 },
  money: { ...rtlRow, flexWrap: "wrap", justifyContent: "space-between", gap: space.xs, paddingVertical: space.xs },
  check: { width: 22, height: 22, borderWidth: 1.5, borderRadius: 6, alignItems: "center", justifyContent: "center", borderColor: color.fieldLine },
  checked: { backgroundColor: color.brand, borderColor: color.brand },
}));

export function Reveal({ children, ...rest }: ViewProps) {
  const reduced = useReducedMotionSetting();
  return <Animated.View {...rest} entering={reduced ? undefined : FadeInDown.duration(210).reduceMotion(ReduceMotion.System)}>{children}</Animated.View>;
}

export function Header({ step, title, description, icon: Icon = ArrowLeftRight }: {
  step?: number; title: string; description: string; icon?: LucideIcon;
}) {
  const s = useExchangeStyles(), color = usePalette();
  return <LinearGradient colors={[color.heroFrom, color.heroTo]} style={s.hero}>
    <View style={s.heroRow}>
      <Icon size={26} color={color.heroAccent} />
      <View style={s.flex}>
        <Txt kind="heading" accessibilityRole="header" tone="onHero">{title}</Txt>
        <Txt kind="small" style={s.gold}>{description}</Txt>
      </View>
    </View>
    {step != null && <View style={s.heroRow} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 4, now: step }} accessibilityLabel="خطوات طلب التبديل">
      {[1, 2, 3, 4].map(i => <View key={i} style={[s.step, i <= step && s.done]} />)}
    </View>}
  </LinearGradient>;
}

export function Choice({ title, hint, icon: Icon = Package, photo, active, disabled = false, onPress, children, check = false, testID }: {
  title: string; hint?: string; icon?: LucideIcon; photo?: string | null; active: boolean; disabled?: boolean; onPress: () => void; children?: React.ReactNode; check?: boolean; testID?: string;
}) {
  const s = useExchangeStyles(), color = usePalette();
  return <Pressable testID={testID} accessibilityRole={check ? "checkbox" : "radio"} accessibilityState={{ checked: active, disabled }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => [s.option, active && s.chosen, pressed && { opacity: 0.74 }]}>
    {!check && (photo ? <Image source={{ uri: photo }} contentFit="contain" style={s.thumbnail} /> :
      <View style={s.badge}><Icon size={19} color={disabled ? color.inkSoft : color.brand} /></View>)}
    <View style={s.flex}>
      <Txt tone={disabled ? "soft" : active ? "brand" : "ink"} style={s.bold}>{title}</Txt>
      {!!hint && <Txt kind="small" tone="soft">{hint}</Txt>}
      {children}
    </View>
    {check || active ? <View style={[s.check, active && s.checked, !check && { borderRadius: 11 }]}>{active && <Check size={16} color={color.onBrand} strokeWidth={3} />}</View>
      : <Circle size={21} color={color.fieldLine} />}
  </Pressable>;
}

export function Figure({ title, amount, hidden, charge = false }: { title: string; amount: number; hidden: boolean; charge?: boolean }) {
  const s = useExchangeStyles(), color = usePalette();
  return <View style={s.money} accessible accessibilityLabel={title + (hidden ? "، المبلغ مخفي" : "، " + formatMoney(amount))}>
    <Txt kind="small" tone={charge ? "danger" : "brand"} style={s.bold}>{title}</Txt>
    {Number.isInteger(amount) && amount >= 0 && amount < 1e10 ?
      <PumpCounter accessible={false} hidden={hidden} value={amount} color={charge ? color.danger : color.brand} size={amount >= 1e8 ? 15 : 19} pace="brisk" />
      : <Txt numeric tone={charge ? "danger" : "brand"}>{hidden ? "••••" : formatMoney(amount)}</Txt>}
  </View>;
}
