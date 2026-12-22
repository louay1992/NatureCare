// Captain 3.1.0 motions from the owner's request and the binding specs (development plan, section 8):
// pull to refresh with 35% resistance, staggered first rows (70 ms), and the long-press context menu (400 ms hold).
// Every motion has a direct alternative and collapses to an immediate change when motion is reduced.
import React, { cloneElement, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  AppState,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import * as Haptics from "expo-haptics";
import { BlurView } from "expo-blur";
import { Icon, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { ease } from "@naturecare/ui";

const native = Platform.OS !== "web";

export interface Refresh {
  refreshing: boolean;
  onRefresh: () => void;
}

/** Pull to refresh (Motion UI 2): the list follows the finger at 35% of its travel. Past the threshold the NatureCare
 *  indicator holds while the fetch runs and the current rows stay readable; then the list settles back. */
export function PullRefresh({ refreshing, onRefresh, children }: Refresh & { children: React.ReactElement<any> }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const { prefs } = React.useContext(UiContext);
  const pull = useAnimatedValue(0),
    spin = useAnimatedValue(0);
  const [atTop, setAtTop] = useState(true);
  const armed = useRef(false),
    busy = useRef(refreshing);
  const [label, setLabel] = useState("");
  const THRESHOLD = 64, // list travel = 183 px of finger at 35%
    HOLD = 56,
    MAX = 120;
  const settle = (to: number) =>
    (motion
      ? Animated.spring(pull, { toValue: to, useNativeDriver: native, speed: 16, bounciness: to ? 6 : 4 })
      : Animated.timing(pull, { toValue: to, duration: 120, useNativeDriver: native })
    ).start();
  useEffect(() => {
    const was = busy.current;
    busy.current = refreshing;
    if (refreshing && !was) {
      settle(HOLD);
      setLabel("جارٍ التحديث");
    } else if (!refreshing && was) {
      settle(0);
      setLabel("");
    }
    if (refreshing && motion) {
      const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: native }));
      loop.start();
      return () => {
        loop.stop();
        spin.setValue(0);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshing, motion]);
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);
  const origin = useRef({ x: 0, y: 0 });
  const travel = (e: GestureResponderEvent) => ({ dx: e.nativeEvent.pageX - origin.current.x, dy: e.nativeEvent.pageY - origin.current.y });
  const release = () => {
    if (armed.current) {
      armed.current = false;
      busy.current = true;
      settle(HOLD);
      setLabel("جارٍ التحديث");
      onRefreshRef.current();
    } else settle(0);
  };
  const gesture = {
    // Record where the finger went down without taking the touch from the list or its buttons.
    onStartShouldSetResponderCapture: (e: GestureResponderEvent) => {
      origin.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
      return false;
    },
    onMoveShouldSetResponderCapture: (e: GestureResponderEvent) => {
      const { dx, dy } = travel(e);
      return !busy.current && atTop && dy > 8 && dy > Math.abs(dx) * 1.4;
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const v = Math.min(MAX, Math.max(0, travel(e).dy * 0.35));
      pull.setValue(v);
      const next = v >= THRESHOLD;
      if (next !== armed.current) {
        armed.current = next;
        if (next && prefs.haptics && native) void Haptics.selectionAsync().catch(() => {});
      }
    },
    onResponderRelease: release,
    onResponderTerminate: () => {
      armed.current = false;
      settle(0);
    },
    onResponderTerminationRequest: () => false,
  };
  const child = cloneElement(children, {
    scrollEventThrottle: 16,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const top = e.nativeEvent.contentOffset.y <= 1;
      setAtTop((was) => (was === top ? was : top));
      children.props.onScroll?.(e);
    },
  });
  return (
    <View style={{ flex: 1 }} {...gesture}>
      <Animated.View
        pointerEvents="none"
        accessibilityLiveRegion="polite"
        accessibilityLabel={label || undefined}
        testID="pull-indicator"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          alignItems: "center",
          zIndex: 2,
          opacity: pull.interpolate({ inputRange: [0, 20, 40], outputRange: [0, 0.4, 1], extrapolate: "clamp" }),
          transform: [{ translateY: pull.interpolate({ inputRange: [0, HOLD, MAX], outputRange: [-36, 10, 30], extrapolate: "clamp" }) }],
        }}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: "center",
            justifyContent: "center",
            shadowColor: colors.navy,
            shadowOpacity: 0.12,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 3,
          }}
        >
          <Animated.View
            style={{
              transform: [
                {
                  rotate: refreshing
                    ? spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] })
                    : pull.interpolate({ inputRange: [0, THRESHOLD], outputRange: ["0deg", "270deg"], extrapolate: "clamp" }),
                },
              ],
            }}
          >
            <Icon name="refresh" size={20} color={colors.action} />
          </Animated.View>
        </View>
      </Animated.View>
      <Animated.View style={{ flex: 1, transform: [{ translateY: pull }] }}>{child}</Animated.View>
    </View>
  );
}

/** Wraps a screen's scroller in PullRefresh when the screen can refresh. */
export function Pull({ refresh, children }: { refresh?: Refresh; children: React.ReactElement<any> }) {
  return refresh ? <PullRefresh {...refresh}>{children}</PullRefresh> : children;
}

/** Staggered rows (Motion UI 22): the first visible rows of a list's first load fade and rise 10 px in 220 ms, each a
 *  little sooner after the one before (0, 50, 90, 125, 155, 185 ms), so the group settles instead of ticking. The group
 *  counts as seen as soon as it starts: a filter change or a remount during the entrance shows rows at once. */
const seen = new Set<string>();
const staggerDelay = [0, 50, 90, 125, 155, 185];
export function Stagger({ index, group, children }: { index: number; group: string; children: React.ReactNode }) {
  const motion = useMotion();
  const [play] = useState(() => motion && index < 6 && !seen.has(group));
  const v = useAnimatedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    seen.add(group);
    const a = Animated.timing(v, { toValue: 1, duration: 220, delay: staggerDelay[index] ?? 0, easing: ease.out, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [play, index, group, v]);
  if (!play) return <>{children}</>;
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

export interface MenuAction {
  label: string;
  icon: string;
  onPress: () => void;
  danger?: boolean;
  /** The section the action is listed under (owner's review, 8 December 2026: twelve rows in one run were hard to scan). */
  group?: string;
}

/** Long press (Motion UI 20): the element dips while held for 400 ms, then lifts to 105% over a dimmed backdrop and
 *  its context menu opens. The same menu opens from the visible «⋯» button and from TalkBack's actions. */
export type MenuHead = {
  name: string;
  number?: string;
  status?: { label: string; ink: string; fill: string };
  amount?: string;
  /** What the amount is, said before it («للتحصيل»). */
  amountLabel?: string;
  place?: string;
};

export function LongPressMenu({
  title,
  subtitle,
  head,
  actions,
  children,
  testID,
}: {
  title: string;
  /** A line under the title that says which order this is (amount · place). */
  subtitle?: string;
  /** A structured head that says at a glance whose order this is: the name large, then its number and state as
   *  pills, then the amount and the place. Replaces title and subtitle on screen; the title stays the spoken name. */
  head?: MenuHead;
  actions: MenuAction[];
  children: (open: () => void) => React.ReactNode;
  testID?: string;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const { prefs } = React.useContext(UiContext);
  const press = useAnimatedValue(1),
    lift = useAnimatedValue(0);
  const [open, setOpen] = useState(false);
  const holder = useRef<React.ElementRef<typeof View>>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    start = useRef<{ x: number; y: number } | null>(null);
  const { height } = useWindowDimensions();
  const show = () => setOpen(true);
  useEffect(() => {
    if (!open) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (prefs.haptics && native) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (motion) {
      Animated.sequence([
        Animated.spring(press, { toValue: 1.05, useNativeDriver: native, speed: 22, bounciness: 6 }),
        Animated.timing(press, { toValue: 1, duration: 160, useNativeDriver: native }),
      ]).start();
      lift.setValue(0);
      Animated.timing(lift, { toValue: 1, duration: 200, easing: ease.out, useNativeDriver: native }).start();
    } else {
      press.setValue(1);
      lift.setValue(1);
    }
    AccessibilityInfo.announceForAccessibility?.("قائمة " + title);
  }, [open, motion, prefs.haptics, press, lift, title]);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
    Animated.timing(press, { toValue: 1, duration: 120, useNativeDriver: native }).start();
  };
  const close = () => setOpen(false);
  const begin = (e: GestureResponderEvent) => {
    start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
    if (motion) Animated.timing(press, { toValue: 0.97, duration: 400, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
    timer.current = setTimeout(() => setOpen(true), 400);
  };
  return (
    <>
      <Animated.View
        ref={holder}
        testID={testID}
        accessibilityActions={[{ name: "longpress", label: "إجراءات " + title }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === "longpress" && setOpen(true)}
        onTouchStart={begin}
        onTouchMove={(e) => {
          const p = start.current;
          // Scrolling while holding is not a long press.
          if (p && (Math.abs(e.nativeEvent.pageX - p.x) > 8 || Math.abs(e.nativeEvent.pageY - p.y) > 8)) cancel();
        }}
        onTouchEnd={cancel}
        onTouchCancel={cancel}
        style={{ transform: [{ scale: press }] }}
      >
        {children(show)}
      </Animated.View>
      <Modal visible={open} transparent animationType="none" onRequestClose={close} statusBarTranslucent>
        {/* A modal renders outside the app root, which fixes the direction to ltr (rows mirror with row-reverse); without
            the same direction here the web page's rtl mirrors the menu a second time. */}
        <View style={{ flex: 1, direction: "ltr" }}>
        <Pressable accessibilityRole="button" accessibilityLabel="إغلاق القائمة" onPress={close} style={{ flex: 1 }}>
          {/* The same backdrop as the sheets: navy dim with a blur where it can be drawn inside a modal; Android has no
              blur target there, so its dim is a little deeper instead. */}
          <Animated.View style={{ flex: 1, opacity: lift }}>
            {Platform.OS !== "android" && <BlurView intensity={24} tint="dark" style={StyleSheet.absoluteFill} />}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === "android" ? "rgba(15,23,42,.38)" : "rgba(15,23,42,.22)" }]} />
          </Animated.View>
        </Pressable>
        <Animated.View
          testID="context-menu"
          accessibilityViewIsModal
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: Math.max(24, height * 0.08),
            backgroundColor: colors.card,
            borderRadius: 24,
            padding: 8,
            gap: 2,
            opacity: lift,
            transform: [
              { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
              { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
            ],
            shadowColor: "#000",
            shadowOpacity: 0.2,
            shadowRadius: 18,
            elevation: 12,
          }}
        >
          {/* A grab bar: the menu reads as a sheet that rose from the card, and the backdrop or «إلغاء» closes it. */}
          <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: 2, marginBottom: 6 }} />
          {head ? (
            // Whose order this is, before what to do with it: the name is the largest thing in the menu, the number and the
            // state are pills, and the money and the place close the band. The band is tinted so it never reads as an action.
            <View testID="context-menu-head" accessible accessibilityRole="header" accessibilityLabel={title}
              style={{ backgroundColor: colors.bg, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, gap: 8, marginBottom: 4 }}>
              <Text numberOfLines={2} style={{ fontWeight: "700", fontSize: 19, lineHeight: 28, color: colors.text }}>{head.name}</Text>
              <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                {!!head.number && (
                  <View style={{ paddingHorizontal: 10, minHeight: 26, justifyContent: "center", borderRadius: 13, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>طلب #{head.number}</Text>
                  </View>
                )}
                {!!head.status && (
                  <View style={{ paddingHorizontal: 10, minHeight: 26, justifyContent: "center", borderRadius: 13, backgroundColor: head.status.fill }}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: head.status.ink }}>{head.status.label}</Text>
                  </View>
                )}
              </View>
              {(!!head.amount || !!head.place) && (
                <View style={{ gap: 4, borderTopWidth: 1, borderColor: colors.border, paddingTop: 8 }}>
                  {!!head.amount && (
                    <View style={[s.row, { gap: 6, alignItems: "baseline" }]}>
                      {!!head.amountLabel && <Text style={{ fontSize: 13, color: colors.muted }}>{head.amountLabel}</Text>}
                      <Text style={{ fontSize: 17, fontWeight: "700", color: colors.primary }}>{head.amount}</Text>
                    </View>
                  )}
                  {!!head.place && (
                    <View style={[s.row, { gap: 6 }]}>
                      <Icon name="pin" size={15} color={colors.muted} />
                      <Text numberOfLines={2} style={{ flex: 1, fontSize: 14, lineHeight: 21, color: colors.muted }}>{head.place}</Text>
                    </View>
                  )}
                </View>
              )}
            </View>
          ) : (
            <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 }}>
              <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 16 }}>
                {title}
              </Text>
              {!!subtitle && <Text numberOfLines={2} style={{ fontSize: 13, color: colors.muted }}>{subtitle}</Text>}
            </View>
          )}
          <ScrollView style={{ maxHeight: height * (head ? 0.5 : 0.62) }} contentContainerStyle={{ gap: 2 }} bounces={false}>
            {groupActions(actions).map(({ group, items }, gi) => (
              <View key={group || "g" + gi} style={{ gap: 2 }}>
                {!!group && (
                  // Sections after the first start under a hairline, so the groups read as groups and not as a long run.
                  <View style={[s.row, { gap: 8, paddingHorizontal: 12, paddingTop: gi ? 10 : 4, paddingBottom: 2 }, gi > 0 && { borderTopWidth: 1, borderColor: colors.border, marginTop: 6, marginHorizontal: 4 }]}>
                    <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.primary, letterSpacing: 0.2 }}>
                      {group}
                    </Text>
                  </View>
                )}
                {items.map((a) => (
                  <Pressable
                    key={a.label}
                    accessibilityRole="menuitem"
                    accessibilityLabel={a.label}
                    onPress={() => {
                      close();
                      // Let the menu close before the action opens its own sheet or app.
                      setTimeout(a.onPress, 60);
                    }}
                    style={({ pressed }) => [
                      s.row,
                      { minHeight: 50, paddingHorizontal: 12, borderRadius: 14, gap: 12, backgroundColor: pressed ? colors.soft : "transparent" },
                      pressed && motion && { transform: [{ scale: 0.985 }] },
                    ]}
                  >
                    <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: a.danger ? colors.dangerFill : colors.soft, alignItems: "center", justifyContent: "center" }}>
                      <Icon name={a.icon} size={18} color={a.danger ? colors.red : colors.primary} />
                    </View>
                    <Text style={{ flex: 1, fontSize: 16, fontWeight: "500", color: a.danger ? colors.red : colors.text }}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إلغاء"
            onPress={close}
            style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", marginTop: 4, borderRadius: 14, backgroundColor: pressed ? colors.border : colors.soft })}
          >
            {/* Stretched and centred, not shrink-wrapped: Android measured the bold word narrower than it draws and put its
                last letter on a hidden second line («إلغا»). */}
            <Text style={{ fontWeight: "700", textAlign: "center", alignSelf: "stretch" }}>إلغاء</Text>
          </Pressable>
        </Animated.View>
        </View>
      </Modal>
    </>
  );
}

/** Actions in their sections, in the order the sections first appear; actions without one lead. */
export function groupActions(actions: MenuAction[]) {
  const out: { group?: string; items: MenuAction[] }[] = [];
  for (const a of actions) {
    const at = out.find((g) => g.group === a.group);
    if (at) at.items.push(a);
    else out.push({ group: a.group, items: [a] });
  }
  return out;
}

/** The visible «⋯» button that opens the same context menu. */
export function MoreButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors, s } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={[s.iconButton, { width: 44, height: 44 }]}>
      <Icon name="more" size={22} color={colors.text} />
    </Pressable>
  );
}

/** Update banner pulse (owner's PR #10, reference section 5): a soft glow around the icon and a light wash over the bar,
 *  850 ms up, 1050 ms down, then 1.6 s rest. It stops while downloading or installing, behind sheets, in the background
 *  and when motion is reduced. */
export function UpdateBanner({ label, version, active, onPress }: { label: string; version: string; active: boolean; onPress: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const pulse = useAnimatedValue(0);
  useEffect(() => {
    if (!motion || !active) return;
    const options = { useNativeDriver: native, isInteraction: false };
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { ...options, toValue: 1, duration: 850, easing: Easing.inOut(Easing.quad) }),
        Animated.timing(pulse, { ...options, toValue: 0, duration: 1050, easing: Easing.inOut(Easing.quad) }),
        Animated.delay(1600),
      ]),
    );
    const stop = () => {
      loop.stop();
      pulse.setValue(0);
    };
    const sync = (state: string) => {
      stop();
      if (state === "active") {
        loop.reset();
        loop.start();
      }
    };
    const sub = AppState.addEventListener("change", sync);
    sync(AppState.currentState || "active");
    return () => {
      sub.remove();
      stop();
    };
  }, [motion, active, pulse]);
  return (
    <Pressable
      testID="update-banner"
      accessibilityRole="button"
      accessibilityLabel={label + " · " + version}
      accessibilityHint="يفتح تفاصيل تحديث التطبيق"
      onPress={onPress}
      style={[s.row, { backgroundColor: colors.soft, paddingHorizontal: 16, paddingVertical: 6, minHeight: 44, overflow: "hidden" }]}
    >
      <Animated.View
        pointerEvents="none"
        style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.accent, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, 0.18] }) }}
      />
      <View style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: 27,
            height: 27,
            borderRadius: 14,
            backgroundColor: colors.accent,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, 0.5] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.3] }) }],
          }}
        />
        <Icon name="refresh" size={18} />
      </View>
      <Text style={{ flex: 1, fontSize: 14, fontWeight: "700" }}>
        {label} · {version}
      </Text>
      <View style={{ transform: [{ rotate: "90deg" }] }}>
        <Icon name="chev" size={16} />
      </View>
    </Pressable>
  );
}

/** Lift the active destination, then settle. Interrupted or reduced motion always leaves a still icon. */
export function TabIcon({ on, children }: { on: boolean; children: React.ReactNode }) {
  const motion = useMotion();
  const phase = useAnimatedValue(1);
  useEffect(() => {
    if (!on || !motion) { phase.setValue(1); return; }
    phase.setValue(0);
    const run = Animated.timing(phase, { toValue:1, duration:260, useNativeDriver:native, isInteraction:false, easing:ease.out });
    run.start();
    return ()=>run.stop();
  }, [on, motion, phase]);
  return <Animated.View style={motion&&on?{transform:[
    {scale:phase.interpolate({inputRange:[0,.52,1],outputRange:[.91,1.08,1]})},
    {translateY:phase.interpolate({inputRange:[0,.52,1],outputRange:[1,-2,0]})}
  ]}:undefined}>{children}</Animated.View>;
}

/** A short highlight for the card the captain was taken to (a new order, a due follow-up); nothing when motion is off. */
export function FlashFrame({ on, children }: { on: boolean; children: React.ReactNode }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(0);
  useEffect(() => {
    if (!on || !motion) return;
    v.setValue(1);
    Animated.timing(v, { toValue: 0, duration: 1400, delay: 250, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
  }, [on, motion, v]);
  // The accent sits on its own layer behind the card and only its opacity fades, so the native driver runs the fade on
  // the UI thread: the highlight starts right after a navigation, when JavaScript is busiest.
  return (
    <View style={{ borderRadius: 22, padding: 2, margin: -2 }}>
      <Animated.View
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: 22, backgroundColor: colors.accent, opacity: v, pointerEvents: "none" }}
      />
      {children}
    </View>
  );
}

/** A count that moves pops once (1 → 1.22 → 1, about 220ms) so the eye sees where an order went; never on first
 *  render, and not at all with reduced motion. */
export function Bump({ value, children }: { value: number; children: React.ReactNode }) {
  const motion = useMotion();
  const scale = useAnimatedValue(1);
  const seen = useRef(value);
  useEffect(() => {
    if (seen.current === value) return;
    seen.current = value;
    if (!motion) return;
    scale.setValue(1);
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.22, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
      Animated.spring(scale, { toValue: 1, speed: 22, bounciness: 10, useNativeDriver: Platform.OS !== "web" }),
    ]).start();
  }, [value, motion, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}
