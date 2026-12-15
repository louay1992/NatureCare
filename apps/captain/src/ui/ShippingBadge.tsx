// The stage badge of a shipping order card (docs/design/captain-shipping-ui.ar.md 2.1 and 3.5): a chip with the stage's
// glyph, a slim five-point journey bar, and the waybill / company / tracking details. When the stage changes the old chip
// leaves (fade + 6dp up, 200ms) and the new one arrives (scale 0.9 to 1, pop, 280ms) while the bar fills (400ms): all on
// the native driver (opacity, transform), nothing sets state per frame. Reduced motion shows the final state at once.
import React, { useEffect, useRef, useState } from "react";
import { AppState, Animated, Platform, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ease } from "@naturecare/ui";
import { Text, Icon, useTheme, useMotion, toneColors } from "./primitives";
import { useAnimatedValue } from "./animation";
import { ShippingGlyph, shippingMotion } from "./ShippingMotion";
import { shippingStages } from "../domain/shipping";
import type { ShippingStage } from "../domain/types";
import {
  badgeLabel, badgeSpec, contactChip, dueChip, createLoopPool, glyphFor, isResting, isWarningStage, segmentHalf, segmentsFilled,
  type BadgeDensity,
} from "./shippingBadgeCore";

const native = Platform.OS !== "web";
// Only the first few badges on a screen keep a truck rolling (the spec asks for three).
const loops = createLoopPool(3);

/** True while the app is in the foreground: loops stop when it is hidden. */
function useAppActive() {
  const [active, setActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active"));
    return () => sub.remove();
  }, []);
  return active;
}

/** The chevron that opens the details turns 180 degrees (200ms, native). */
function Turn({ open, children }: { open: boolean; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(open ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.timing(v, { toValue: open ? 1 : 0, duration: 200, easing: ease.out, useNativeDriver: native }).start();
    else v.setValue(open ? 1 : 0);
  }, [open, motion, v]);
  return <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>{children}</Animated.View>;
}

/** Five slim segments that fill from the right (the start in RTL) as the parcel moves on. */
function JourneyBar({ stage, height, ink, track }: { stage: ShippingStage; height: number; ink: string; track: string }) {
  const motion = useMotion();
  const filled = segmentsFilled(stage);
  const half = segmentHalf(stage);
  const target = (i: number) => (filled[i] ? (i === 0 && half ? 0.5 : 1) : 0);
  const values = [useAnimatedValue(target(0)), useAnimatedValue(target(1)), useAnimatedValue(target(2)), useAnimatedValue(target(3)), useAnimatedValue(target(4))];
  useEffect(() => {
    const anims = values.map((v, i) => Animated.timing(v, { toValue: target(i), duration: shippingMotion.journey, delay: i * 60, easing: ease.inOut, useNativeDriver: native }));
    if (!motion) { values.forEach((v, i) => v.setValue(target(i))); return; }
    const run = Animated.parallel(anims);
    run.start();
    return () => run.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, motion]);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row-reverse", gap: 3, height }}>
      {values.map((v, i) => (
        <View key={i} style={{ flex: 1, borderRadius: height, backgroundColor: track, overflow: "hidden" }}>
          <Animated.View style={{ flex: 1, backgroundColor: ink, borderRadius: height, transformOrigin: "right center", transform: [{ scaleX: v }] }} />
        </View>
      ))}
    </View>
  );
}

export function ShippingBadge({
  stage, waybill, density, room, expanded, onToggle, company, visible = true, trackingUrl, onTrack, onCopy, contact, due, testID,
}: {
  stage: ShippingStage;
  waybill?: string | null;
  density: BadgeDensity;
  /** width / (fontScale x fontFactor): the card's own measure of the room it has. */
  room: number;
  /** The details (waybill, company, tracking). Controlled with `onToggle`, otherwise the badge keeps its own state. */
  expanded?: boolean;
  onToggle?: () => void;
  company?: string | null;
  /** The card is on screen: the glyph plays and the truck may roll. */
  visible?: boolean;
  trackingUrl?: string | null;
  onTrack?: () => void;
  /** Copies the whole waybill; the badge shows its own check. */
  onCopy?: (waybill: string) => void;
  /** orders.shipping_contact: while awaiting confirmation, the last contact outcome shows as a small chip. */
  contact?: "no_answer" | "closed" | "other" | null;
  /** The due state of this order (captain_shipping_due): shows a second chip next to the stage chip. */
  due?: { state: "pickup" | "return" } | null;
  testID?: string;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const appActive = useAppActive();
  const spec = badgeSpec(density, room);
  const [own, setOwn] = useState(false);
  const open = expanded ?? own;
  const toggle = onToggle ?? (() => setOwn((v) => !v));
  const [shown, setShown] = useState(stage);
  const [copied, setCopied] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(t);
  }, [copied]);

  // The chip changes in two beats: the old one leaves, the new one arrives; the swap is one state change between them.
  const op = useAnimatedValue(1), ty = useAnimatedValue(0), sc = useAnimatedValue(1);
  useEffect(() => {
    if (stage === shown) return;
    // One state change per stage change (never per frame): the swap between the leave and arrive beats.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!motion) { setShown(stage); return; }
    const arrive = () => {
      if (!alive.current) return;
      setShown(stage);
      op.setValue(0); ty.setValue(0); sc.setValue(0.9);
      Animated.parallel([
        Animated.timing(op, { toValue: 1, duration: shippingMotion.stage.in, easing: ease.out, useNativeDriver: native }),
        Animated.timing(sc, { toValue: 1, duration: shippingMotion.stage.in, easing: ease.pop, useNativeDriver: native }),
      ]).start();
    };
    const leave = Animated.parallel([
      Animated.timing(op, { toValue: 0, duration: shippingMotion.stage.out, easing: ease.out, useNativeDriver: native }),
      Animated.timing(ty, { toValue: -6, duration: shippingMotion.stage.out, easing: ease.out, useNativeDriver: native }),
    ]);
    leave.start(({ finished }) => { if (finished) arrive(); });
    return () => leave.stop();
  }, [stage, shown, motion, op, ty, sc]);

  const meta = shippingStages[shown];
  const t = toneColors(colors, meta.tone);
  const resting = isResting(shown);
  const wantLoop = visible && appActive && shown === "in_transit" && motion;
  const [looping, setLooping] = useState(false);
  useEffect(() => {
    if (!wantLoop || !loops.claim()) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLooping(true);
    return () => { loops.release(); setLooping(false); };
  }, [wantLoop]);

  const hasDetails = !!waybill || !!company || !!trackingUrl;
  const detailsOpen = spec.toggle ? open && hasDetails : true;
  const showWaybill = !!waybill && (spec.waybillInline || detailsOpen);
  const showCompany = !!company && (spec.companyInline || detailsOpen);
  const showTrack = !!trackingUrl && !!onTrack && detailsOpen;
  const barInk = isWarningStage(stage) ? colors.warning : stage === "return_received" || stage === "reassigned" ? colors.muted : colors.primary;
  const chip = stage === "awaiting_confirmation" ? contactChip(contact) : null;
  const chipTone = chip ? toneColors(colors, chip.tone) : null;
  const dueC = dueChip(due, stage);
  const dueTone = dueC ? toneColors(colors, dueC.tone) : null;

  const copyIt = () => {
    if (!waybill) return;
    if (onCopy) onCopy(waybill);
    else void import("expo-clipboard").then((c) => c.setStringAsync(waybill)).catch(() => {});
    if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
    setCopied(true);
  };
  const waybillRow = showWaybill && (
    <View style={[s.row, { gap: 6, minHeight: 28 }]}>
      <Text style={{ fontSize: 12, lineHeight: 20, color: colors.muted }}>بوليصة</Text>
      <Text
        testID={testID ? testID + "-waybill" : undefined}
        numberOfLines={1}
        ellipsizeMode="middle"
        accessibilityLabel={"رقم البوليصة " + waybill}
        style={{ flexShrink: 1, minWidth: 96, fontSize: 14, lineHeight: 22, fontWeight: "700", textAlign: "left", writingDirection: "ltr", fontVariant: ["tabular-nums"], color: colors.text }}
      >
        {waybill}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copied ? "تم النسخ" : "نسخ رقم البوليصة"}
        onPress={copyIt}
        hitSlop={4}
        style={({ pressed }) => [s.row, { minHeight: 44, minWidth: 44, marginVertical: -10, justifyContent: "center", gap: 4, paddingHorizontal: 8, borderRadius: 14, backgroundColor: copied ? colors.successFill : pressed ? colors.soft : "transparent" }]}
      >
        <Icon name={copied ? "check" : "copy"} size={16} color={copied ? colors.green : colors.primary} />
        {copied && <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: colors.green }}>تم النسخ</Text>}
      </Pressable>
    </View>
  );
  return (
    <View testID={testID} style={{ gap: density === "dense" ? 4 : 6 }}>
      <View style={[s.row, { flexWrap: "wrap", gap: 6, justifyContent: "space-between" }]}>
        <Animated.View
          accessible
          accessibilityRole="text"
          accessibilityLabel={badgeLabel(meta.label, waybill, company)}
          accessibilityLiveRegion="polite"
          style={[s.row, { backgroundColor: t.fill, borderRadius: 14, paddingHorizontal: 10, minHeight: density === "dense" ? 26 : 30, gap: 6, flexShrink: 1, opacity: op, transform: [{ translateY: ty }, { scale: sc }] }]}
        >
          <ShippingGlyph key={shown} name={glyphFor(shown)} size={spec.glyph} color={t.ink} play={visible && appActive} loop={looping} />
          <Text numberOfLines={spec.labelLines} style={{ fontSize: density === "dense" ? 12 : 13, lineHeight: 21, fontWeight: "700", color: t.ink, flexShrink: 1 }}>{meta.label}</Text>
        </Animated.View>
        {dueC && dueTone && (
          <View accessible accessibilityRole="text" accessibilityLabel={dueC.label} style={[s.row, { backgroundColor: dueTone.fill, borderRadius: 12, paddingHorizontal: 9, minHeight: 24, flexShrink: 0 }]}>
            <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: dueTone.ink }}>{dueC.label}</Text>
          </View>
        )}
        {chip && chipTone && (
          <View accessible accessibilityRole="text" accessibilityLabel={"آخر تواصل: " + chip.label} style={[s.row, { backgroundColor: chipTone.fill, borderRadius: 12, paddingHorizontal: 9, minHeight: 24, flexShrink: 0 }]}>
            <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: chipTone.ink }}>{chip.label}</Text>
          </View>
        )}
        {spec.toggle && hasDetails && (
          <Pressable
            testID={testID ? testID + "-toggle" : undefined}
            accessibilityRole="button"
            accessibilityLabel={open ? "إخفاء تفاصيل الشحنة" : "إظهار تفاصيل الشحنة"}
            accessibilityState={{ expanded: open }}
            onPress={toggle}
            style={({ pressed }) => ({ width: 44, height: 44, marginVertical: -10, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: pressed || open ? colors.soft : "transparent" })}
          >
            <Turn open={open}><Icon name="chev" size={16} color={colors.primary} /></Turn>
          </Pressable>
        )}
      </View>
      {spec.bar > 0 && <JourneyBar stage={stage} height={spec.bar} ink={resting && stage === "delivered_by_carrier" ? colors.green : barInk} track={colors.border} />}
      {(showWaybill || showCompany || showTrack) && (
        <DetailsIn>
          {waybillRow}
          {showCompany && (
            <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 22, color: colors.muted }}>الشركة: {company}</Text>
          )}
          {showTrack && (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="تتبّع الشحنة"
              onPress={onTrack}
              style={({ pressed }) => [s.row, { alignSelf: "flex-start", minHeight: 44, gap: 6, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.soft : "transparent" }]}
            >
              <Icon name="pin" size={16} color={colors.primary} />
              <Text style={{ fontSize: 13, lineHeight: 22, fontWeight: "700", color: colors.primary }}>تتبّع الشحنة</Text>
            </Pressable>
          )}
        </DetailsIn>
      )}
    </View>
  );
}

/** The details arrive with a short rise and fade (280ms, native); with reduced motion they are simply there. */
function DetailsIn({ children }: { children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) { v.setValue(1); return; }
    const a = Animated.timing(v, { toValue: 1, duration: shippingMotion.stage.in, easing: ease.out, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [motion, v]);
  return <Animated.View style={{ gap: 4, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>{children}</Animated.View>;
}
