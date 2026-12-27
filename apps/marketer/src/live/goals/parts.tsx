// Small pieces shared by the «أهدافي» screens: the goal's icon tile and the art of an arrival, a section heading, an
// entry row that opens a sheet, a row with a switch, the «بعد التسليم» tag, a word-and-icon state, a count stepper and
// the press feedback of a card (motion map rows 9 and 12). Nothing here reads the server.
import React from "react";
import { Pressable, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { BookOpen, ChevronLeft, Gift, Heart, Home, Minus, Plane, Plus, Smartphone, Sprout, Target, type LucideIcon } from "lucide-react-native";
import { HatchSwatch } from "@naturecare/ui";
import { FlexSwitch } from "../../design/FlexSwitch";
import { useFeedback } from "../../design/Feedback";
import { Txt } from "../../design/kit";
import { themedStyles, useCorners, usePalette, useTextScale } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { tabular } from "../storefront/ClubParts";
import { GOALS_MOTION } from "./motion";

const press = cubicBezier(0.23, 1, 0.32, 1);

/** The icons a goal can carry (model GOAL_ICONS). An unknown key from a newer server draws the target. */
export const GOAL_ICON: Record<string, LucideIcon> = { target: Target, home: Home, gift: Gift, plane: Plane, book: BookOpen, heart: Heart, phone: Smartphone, sprout: Sprout };
export const GOAL_ICON_LABEL: Record<string, string> = { target: "هدف", home: "بيت", gift: "هدية", plane: "سفر", book: "تعلّم", heart: "عائلة", phone: "هاتف", sprout: "بداية" };
/** The goal's own icon by its key. */
export function GoalGlyph({ icon, size, color, strokeWidth = 1.8 }: { icon: string; size: number; color: string; strokeWidth?: number }) {
  return React.createElement(GOAL_ICON[icon] ?? Target, { size, color, strokeWidth, "aria-hidden": true });
}

/** Rows stack (label above value) when her text is large: app size × system size. */
export function useLargeText() {
  return useTextScale() * useWindowDimensions().fontScale >= 1.2;
}

export function GoalIconTile({ icon, size = 44, tone = "brand" }: { icon: string; size?: number; tone?: "brand" | "gold" | "rest" }) {
  const c = usePalette();
  const corners = useCorners();
  const bg = tone === "gold" ? c.goldSoft : tone === "rest" ? c.surfaceAlt : c.brandSoft;
  const ink = tone === "gold" ? c.goldInk : tone === "rest" ? c.inkSoft : c.brand;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden
      style={{ width: size, height: size, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: bg, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <GoalGlyph icon={icon} size={Math.round(size * 0.5)} color={ink} />
    </View>
  );
}

/** The art of an arrival: the goal's own icon on a soft ground with a sprig on each side, and a gold flag when the goal
 * was reached. It settles once with the card (scale 0.92 → 1, 280 ms) and never loops; reduced motion shows it in place. */
export function GoalArrivalArt({ icon, reached, height, entered, reduced }: { icon: string; reached: boolean; height: number; entered: boolean; reduced: boolean }) {
  const c = usePalette();
  const size = Math.min(height, 148);
  const shown = entered || reduced;
  return (
    <Animated.View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden
      style={{ width: size * 1.25, height: size, alignItems: "center", justifyContent: "center", opacity: shown ? 1 : 0, transform: [{ scale: shown ? 1 : 0.92 }],
        transitionProperty: ["opacity", "transform"], transitionDuration: reduced ? 0 : 280, transitionTimingFunction: press }}>
      <Svg width={size * 1.25} height={size} viewBox="0 0 150 120" style={StyleSheet.absoluteFill}>
        <Circle cx={75} cy={60} r={46} fill={reached ? c.goldSoft : c.brandSoft} />
        <Circle cx={75} cy={60} r={46} fill="none" stroke={reached ? c.gold : c.brand} strokeWidth={1.5} strokeDasharray={reached ? undefined : "3 6"} opacity={0.8} />
        {/* Sprigs: growth beside the goal, in the brand's own leaf. */}
        <Path d="M22 96 C22 82 24 74 30 64" stroke={c.brand} strokeWidth={2.2} strokeLinecap="round" fill="none" />
        <Path d="M27 76 C19 76 15 70 15 63 C22 63 27 68 27 76 Z" fill={c.brand} />
        <Path d="M30 68 C36 67 40 62 40 55 C33 56 29 61 30 68 Z" fill={c.success} opacity={0.85} />
        <Path d="M128 96 C128 84 126 78 121 70" stroke={c.brand} strokeWidth={2.2} strokeLinecap="round" fill="none" />
        <Path d="M124 80 C131 80 135 75 135 68 C128 68 124 73 124 80 Z" fill={c.success} opacity={0.85} />
        {reached && <>
          <Path d="M112 34 L112 10" stroke={c.goldInk} strokeWidth={2} strokeLinecap="round" />
          <Path d="M112 11 L126 16 L112 21 Z" fill={c.gold} />
        </>}
        <Circle cx={40} cy={22} r={2.4} fill={c.gold} opacity={0.75} />
        <Circle cx={52} cy={12} r={1.6} fill={c.gold} opacity={0.55} />
      </Svg>
      {/* In a view of its own, so it stacks over the drawing on the web too. */}
      <View><GoalGlyph icon={icon} size={Math.round(size * 0.36)} color={reached ? c.goldInk : c.brand} strokeWidth={1.7} /></View>
    </Animated.View>
  );
}

/** A heading inside the section, with an optional short note on its far side. */
export function SectionTitle({ title, note }: { title: string; note?: string }) {
  return (
    <View style={{ ...rtlRow, gap: space.sm, flexWrap: "wrap", paddingHorizontal: space.xs }}>
      <Txt kind="small" tone="soft" accessibilityRole="header" style={{ flex: 1, minWidth: 0, fontFamily: font.bold }}>{title}</Txt>
      {!!note && <Txt kind="caption" tone="faint">{note}</Txt>}
    </View>
  );
}

/** A card that answers a press by sinking a little (scale 0.98, 100 ms) and leads somewhere; never a success motion. */
export function PressCard({ label, hint, onPress, children, style, testID, disabled }: {
  label: string; hint?: string; onPress: () => void; children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled }} disabled={disabled}
      onPress={onPress} pressRetentionOffset={12} testID={testID}>
      {({ pressed }) => (
        <Animated.View style={[style, { transform: [{ scale: pressed ? 0.98 : 1 }], transitionProperty: ["transform"], transitionDuration: GOALS_MOTION.press, transitionTimingFunction: press }]}>
          {children}
        </Animated.View>
      )}
    </Pressable>
  );
}

/** One row that opens a sheet: an icon tile, a title, where it stands in a few words, and the way forward. A full-width
 * row tints under the finger; it never scales. */
export function ToolRow({ icon: Icon, title, detail, onPress, badge, testID, standalone }: { standalone?: boolean; icon: LucideIcon; title: string; detail: string; onPress: () => void; badge?: string; testID?: string }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail} onPress={onPress} testID={testID}
      style={({ pressed }) => [s.toolRow, standalone && s.standalone, pressed && { backgroundColor: c.surfaceAlt }]}>
      <View style={s.toolTile}><Icon size={19} color={c.brand} strokeWidth={1.8} aria-hidden /></View>
      <View style={s.flex}>
        <Txt kind="small" style={s.bold}>{title}</Txt>
        <Txt kind="caption" tone="soft">{detail}</Txt>
      </View>
      {!!badge && <View style={s.count}><Txt kind="caption" tone="brand" style={[s.bold, tabular]}>{badge}</Txt></View>}
      <ChevronLeft size={18} color={c.inkSoft} aria-hidden />
    </Pressable>
  );
}

/** A setting with its switch. The words wrap freely; the switch keeps its place on the far side. `busy` holds the switch
 * where it is until the server answers. */
export function SwitchRow({ title, detail, value, onChange, busy, label, testID }: {
  title: string; detail?: string; value: boolean; onChange: (next: boolean) => void; busy?: boolean; label?: string; testID?: string;
}) {
  const s = useStyles();
  return (
    <View style={s.switchRow} testID={testID}>
      <View style={s.flex}>
        <Txt kind="small" style={s.bold}>{title}</Txt>
        {!!detail && <Txt kind="caption" tone="soft">{detail}</Txt>}
      </View>
      <FlexSwitch value={value} onValueChange={onChange} disabled={busy} accessibilityLabel={label ?? title} accessibilityState={{ busy: !!busy }} />
    </View>
  );
}

/** «بعد التسليم»: the mark of an amount that is only expected, hatched like its part of the bar. */
export function AfterDeliveryTag({ label = "بعد التسليم" }: { label?: string }) {
  const s = useStyles();
  return (
    <View style={s.tag}>
      <HatchSwatch width={14} height={9} />
      <Txt kind="caption" tone="brand" style={s.bold}>{label}</Txt>
    </View>
  );
}

/** A state as a word with its icon, on a soft ground: never colour alone. */
export function StateWord({ icon: Icon, label, tone = "neutral" }: { icon: LucideIcon; label: string; tone?: "neutral" | "success" | "warning" | "gold" | "brand" | "info" }) {
  const c = usePalette();
  const look = { neutral: [c.surfaceAlt, c.inkSoft], success: [c.successSoft, c.success], warning: [c.warningSoft, c.warning], gold: [c.goldSoft, c.goldInk],
    brand: [c.brandSoft, c.brand], info: [c.infoSoft, c.info] }[tone];
  return (
    <View style={{ ...rtlRow, alignSelf: "flex-end", gap: space.xs, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: look[0], maxWidth: "100%" }}>
      <Icon size={13} color={look[1]} strokeWidth={2} aria-hidden />
      <Txt kind="caption" style={{ color: look[1], fontFamily: font.bold, flexShrink: 1 }}>{label}</Txt>
    </View>
  );
}

/** A count between two 48 dp buttons («ماذا لو سُلِّم N طلباً؟»). Each press is one step and one light tick. */
export function CountStepper({ value, min = 0, max, onChange, label, unit }: { value: number; min?: number; max: number; onChange: (next: number) => void; label: string; unit: string }) {
  const c = usePalette();
  const s = useStyles();
  const tick = useFeedback();
  const step = (by: number) => { const next = Math.max(min, Math.min(max, value + by)); if (next !== value) { tick(); onChange(next); } };
  const side = (by: number, Icon: LucideIcon, name: string) => {
    const off = by < 0 ? value <= min : value >= max;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ disabled: off }} disabled={off} onPress={() => step(by)}
        style={({ pressed }) => [s.stepButton, { opacity: off ? 0.4 : 1, backgroundColor: pressed ? c.brandSoft : c.surface }]}>
        <Icon size={20} color={c.brand} strokeWidth={2.2} aria-hidden />
      </Pressable>
    );
  };
  return (
    <View style={s.stepper} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: unit }}>
      {/* Mirrored for right-to-left: less on the right, more on the left (the way forward). */}
      {side(-1, Minus, "إنقاص طلب")}
      <View style={s.stepValue} accessibilityLiveRegion="polite">
        <Txt kind="heading" style={[{ textAlign: "center" }, tabular]}>{unit}</Txt>
      </View>
      {side(1, Plus, "زيادة طلب")}
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  toolRow: { ...rtlRow, gap: space.md, minHeight: touch + 12, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: corners.md, borderCurve: "continuous" },
  standalone: { minHeight: 69, paddingVertical: space.md, borderRadius: 17, backgroundColor: c.surface, borderColor: c.line, borderWidth: 1 },
  toolTile: { width: 38, height: 38, borderRadius: corners.sm, borderCurve: "continuous", backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" },
  count: { minWidth: 26, paddingHorizontal: space.sm, paddingVertical: 1, borderRadius: radius.pill, backgroundColor: c.brandSoft, alignItems: "center" },
  switchRow: { ...rtlRow, gap: space.md, minHeight: touch + 8 },
  tag: { ...rtlRow, alignSelf: "flex-end", gap: space.xs, paddingHorizontal: space.sm, paddingVertical: 1, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  stepper: { ...rtlRow, gap: space.sm, alignSelf: "stretch" },
  stepButton: { width: touch + 4, height: touch + 4, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1.5, borderColor: c.lineStrong, alignItems: "center", justifyContent: "center" },
  stepValue: { flex: 1, minWidth: 0, minHeight: touch + 4, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm },
}));
