// The product's availability badge (docs/product-availability-plan.ar.md §5.2): one short pill on the catalogue card,
// in search, favourites, the family card and the product page, with the owner's words (availability.ts). A label that
// changes crossfades with a short slide; a governorate several warehouses serve reads «متاح في محافظة دمشق في
// المناطق…» and opens the list of its areas in a small popover pointing at the badge. Colour is never the only signal:
// every badge has its glyph and its words, and the screen reader hears the areas too. Reduced motion: instant.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, ScrollView, View, useWindowDimensions, type LayoutRectangle, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { landRun } from "./readableFade";
import type { AvailabilityBadgeView } from "./availability";
import { useLayerBack } from "./layerBack";
import { duration, ease, native } from "./motion";
import { meaningColors, useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow, touch } from "./internal";

function Glyph({ kind, color, size }: { kind: AvailabilityBadgeView["glyph"]; color: string; size: number }) {
  if (kind === "available") return <Svg width={size} height={size} viewBox="0 0 16 16"><Circle cx={8} cy={8} r={6.5} fill={color} opacity={0.22} /><Circle cx={8} cy={8} r={3.6} fill={color} /></Svg>;
  if (kind === "out") return <Svg width={size} height={size} viewBox="0 0 16 16"><Circle cx={8} cy={8} r={6.4} stroke={color} strokeWidth={1.7} fill="none" /><Path d="M5.3 5.3 L10.7 10.7" stroke={color} strokeWidth={1.7} strokeLinecap="round" /></Svg>;
  // An hourglass: on request, or soon.
  return <Svg width={size} height={size} viewBox="0 0 16 16"><Path d="M4.5 2.5 H11.5 M4.5 13.5 H11.5 M5.2 2.5 C5.2 6 10.8 6 10.8 8 C10.8 10 5.2 10 5.2 13.5 M10.8 2.5 C10.8 6 5.2 6 5.2 8 C5.2 10 10.8 10 10.8 13.5"
    stroke={color} strokeWidth={1.5} strokeLinecap="round" fill="none" />{kind === "soon" && <Circle cx={8} cy={11.6} r={1.3} fill={color} />}</Svg>;
}

export type AvailabilityBadgeProps = {
  view: AvailabilityBadgeView | null | undefined;
  size?: "small" | "regular";
  /** Shows the soon line under the badge (the product page). */
  showSoon?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function AvailabilityBadge({ view, size = "small", showSoon = false, testID, style }: AvailabilityBadgeProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const window = useWindowDimensions();
  const fade = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  const key = view ? `${view.text}|${view.meaning}` : "";
  // The crossfade: the new words rise in over the old ones' place (no motion under Reduce Motion).
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduced) { fade.setValue(1); return; }
    fade.setValue(0);
    return landRun(Animated.timing(fade, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }), () => fade.setValue(1), duration.enter);
  }, [key, reduced, fade]);
  const anchor = useRef<any>(null);
  const [rect, setRect] = useState<LayoutRectangle | null>(null);
  const appear = useRef(new Animated.Value(0)).current;
  const close = useCallback(() => {
    landRun(Animated.timing(appear, { toValue: 0, duration: reduced ? 0 : duration.exit, easing: ease.out, useNativeDriver: native }), () => setRect(null), duration.exit);
  }, [appear, reduced]);
  useLayerBack(!!rect, close);
  useEffect(() => {
    if (!rect) return;
    appear.setValue(reduced ? 1 : 0);
    if (!reduced) return landRun(Animated.timing(appear, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }), () => appear.setValue(1), duration.feedback);
  }, [rect, appear, reduced]);
  if (!view) return null;
  const c = meaningColors(theme, view.meaning);
  const small = size === "small";
  const pill = (
    <Animated.View style={[rtlRow, { gap: 4, alignSelf: "flex-start", backgroundColor: c.fill, borderRadius: 999, paddingHorizontal: small ? 8 : 10,
      minHeight: small ? 22 : 28, maxWidth: "100%", opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [3, 0] }) }] }]}>
      <Glyph kind={view.glyph} color={c.ink} size={small ? 12 : 14} />
      <T size={small ? 11.5 : 13} bold color={c.ink} numberOfLines={1} style={{ flexShrink: 1, lineHeight: small ? 17 : 20 }}>{view.text}</T>
    </Animated.View>
  );
  const soon = showSoon && view.soon ? <T size={12.5} color={theme.inkSoft} style={{ marginTop: 2 }}>{view.soon}</T> : null;
  if (!view.areas) {
    return <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={view.spoken} style={[{ maxWidth: "100%" }, style]}>{pill}{soon}</View>;
  }
  const width = Math.min(280, window.width - 24);
  const left = rect ? Math.min(Math.max(12, rect.x + rect.width - width), window.width - width - 12) : 0;
  const below = rect ? rect.y + rect.height + 8 : 0;
  const flip = rect ? below + 220 > window.height : false;
  return (
    <View style={[{ maxWidth: "100%" }, style]}>
      <Pressable ref={anchor} testID={testID} accessibilityRole="button" accessibilityLabel={view.spoken} accessibilityHint="يعرض المناطق المتاحة"
        hitSlop={{ top: Math.max(0, (touch - 22) / 2), bottom: Math.max(0, (touch - 22) / 2) }}
        onPress={() => anchor.current?.measureInWindow((x: number, y: number, w: number, h: number) => setRect({ x, y, width: w, height: h }))}
        style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1, alignSelf: "flex-start", maxWidth: "100%" })}>{pill}</Pressable>
      {soon}
      <Modal transparent visible={!!rect} onRequestClose={close} animationType="none" statusBarTranslucent>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="إغلاق قائمة المناطق">
          <Animated.View accessibilityViewIsModal testID={testID ? `${testID}-areas` : undefined}
            style={{ position: "absolute", left, width, ...(flip && rect ? { bottom: window.height - rect.y + 8 } : { top: below }), opacity: appear,
              transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [flip ? 6 : -6, 0] }) }, { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
              backgroundColor: theme.surface, borderRadius: theme.radius.md, borderCurve: "continuous", borderWidth: 1, borderColor: theme.line,
              padding: 12, gap: 6, boxShadow: "0 8px 24px rgba(8,30,18,0.18)" }}>
            <T size={14} bold accessibilityRole="header">{view.areas.title}</T>
            <ScrollView style={{ maxHeight: 200 }} contentContainerStyle={{ gap: 8 }}>
              {view.areas.groups.map((group) => (
                <View key={group.province} style={{ gap: 4 }}>
                  {view.areas!.groups.length > 1 && <T size={12.5} bold color={theme.inkSoft}>{group.province}</T>}
                  <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 }}>
                    {group.names.map((name) => (
                      <View key={name} style={{ backgroundColor: theme.successSoft, borderRadius: 999, paddingHorizontal: 10, minHeight: 26, justifyContent: "center" }}>
                        <T size={12.5} color={theme.success}>{name}</T>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
          </Animated.View>
        </Pressable>
      </Modal>
    </View>
  );
}

/** A panel that opens by its height (the cart line's status): measured once laid out, grown from 0 with a strong
 *  ease-out, its words fading in after the first third. Reduced motion: shown at once. */
export function HeightReveal({ children, open = true, testID, style }: { children: React.ReactNode; open?: boolean; testID?: string; style?: StyleProp<ViewStyle> }) {
  const reduced = useReduceMotion();
  const [measured, setMeasured] = useState(0);
  const height = useRef(new Animated.Value(0)).current;
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const to = open ? measured : 0;
    if (!measured && open) return;
    if (reduced) { height.setValue(to); shown.setValue(open ? 1 : 0); return; }
    Animated.parallel([
      Animated.timing(height, { toValue: to, duration: open ? duration.enter : duration.exit, easing: ease.out, useNativeDriver: false }),
      Animated.timing(shown, { toValue: open ? 1 : 0, duration: open ? duration.enter : duration.exit, delay: open ? 80 : 0, easing: ease.out, useNativeDriver: false }),
    ]).start();
  }, [open, measured, reduced, height, shown]);
  return (
    <Animated.View testID={testID} style={[{ height: measured ? height : undefined, overflow: "hidden", opacity: measured ? 1 : 0 }, style]}>
      <Animated.View style={{ opacity: shown, position: measured ? "absolute" : "relative", left: 0, right: 0, top: 0 }}
        onLayout={(e) => { const h = Math.ceil(e.nativeEvent.layout.height); if (Math.abs(h - measured) > 1) setMeasured(h); }}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

/** Its child turns a little to each side once whenever `play` changes (the bell when she subscribes). No loop;
 *  nothing under Reduce Motion. */
export function Nudge({ play, children }: { play: number | string; children: React.ReactNode }) {
  const reduced = useReduceMotion();
  const turn = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduced) return;
    turn.setValue(0);
    Animated.sequence([
      Animated.timing(turn, { toValue: -1, duration: 90, easing: ease.out, useNativeDriver: native }),
      Animated.timing(turn, { toValue: 1, duration: 120, easing: ease.inOut, useNativeDriver: native }),
      Animated.timing(turn, { toValue: -0.5, duration: 110, easing: ease.inOut, useNativeDriver: native }),
      Animated.timing(turn, { toValue: 0, duration: 130, easing: ease.out, useNativeDriver: native }),
    ]).start();
  }, [play, reduced, turn]);
  return <Animated.View style={{ transformOrigin: "50% 10%", transform: [{ rotate: turn.interpolate({ inputRange: [-1, 1], outputRange: ["-16deg", "16deg"] }) }] }}>{children}</Animated.View>;
}
