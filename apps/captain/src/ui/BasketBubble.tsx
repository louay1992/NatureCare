// The preparation basket as a living logo (owner's request, 2 December 2026): a small bubble the captain can drag
// anywhere, instead of a wide pill sitting over the order cards.
//   - The NatureCare basket (green woven body, gold handle) holds the products still to prepare: they peek over the
//     rim while it is loaded, and a gold ring around the bubble fills as the captain prepares them.
//   - Loaded, it gives a short shake when it appears and twice more 7 s apart (never while held); more products start
//     it again. A count badge says how much is left.
//   - Once everything is prepared the products hop out, the ring turns green with a check, and the bubble jumps once
//     (with a success haptic), then stays calm.
//   - Drag: it follows the finger 1:1 on the UI thread, lifts while held, and on release snaps to the nearest side with
//     the finger's speed; the place is kept in the captain's preferences. A first-time hint says it can be moved.
// Reduced motion: no shake, no jumps; every change settles at once. Screen readers get a button with the count.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { EASE_OUT } from "./easing";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { Icon, Text, UiContext, useMotion, useTheme } from "./primitives";

const native = Platform.OS !== "web";
const SIZE = 62;
const ARect = Animated.createAnimatedComponent(Rect);
const ACircle = Animated.createAnimatedComponent(Circle);

export function BasketBubble({ remaining, total, side, y, onOpen, onPlace, insets, label, showHint, onHintSeen }: {
  /** Products (kinds or pieces, per the captain's preference) still to prepare. */
  remaining: number;
  total: number;
  side: "left" | "right";
  /** Vertical place between the top and bottom limits, 0..1 (1 = just above the bottom bar). */
  y: number;
  onOpen: () => void;
  onPlace: (side: "left" | "right", y: number) => void;
  insets: { top: number; bottom: number; left: number; right: number };
  label: string;
  showHint: boolean;
  onHintSeen: () => void;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const { prefs } = React.useContext(UiContext);
  const { width, height } = useWindowDimensions();
  const ready = total > 0 && remaining <= 0;
  const progress = total > 0 ? Math.max(0, Math.min(1, 1 - remaining / total)) : 1;

  // Where it may live: below the header, above the bottom bar, on either side.
  const minY = insets.top + 150, maxY = Math.max(minY + 1, height - insets.bottom - 92 - SIZE);
  const leftX = 14 + insets.left, rightX = width - SIZE - 14 - insets.right;
  const homeX = side === "left" ? leftX : rightX, homeY = minY + (maxY - minY) * Math.max(0, Math.min(1, y));
  const x = useSharedValue(homeX), top = useSharedValue(homeY);
  const startX = useSharedValue(0), startY = useSharedValue(0);
  // Where the finger first touched, on the screen. The drag is measured from there, not from where it was recognised
  // (a gesture's own translation restarts at its activation), so the bubble stays under the finger it was picked with.
  const downX = useSharedValue(0), downY = useSharedValue(0);
  const lift = useSharedValue(0), press = useSharedValue(1), tilt = useSharedValue(0), hop = useSharedValue(0);
  const appear = useSharedValue(motion ? 0 : 1);
  const fill = useSharedValue(progress), items = useSharedValue(ready ? 0 : 1);
  // A finger on it holds it still: it never shakes in the captain's hand.
  const held = useSharedValue(0);

  // A new size of screen or a place chosen elsewhere (preferences) moves it there. The place the captain just dropped it
  // on comes back through the preferences too: that one is skipped, so the landing spring is not cut short.
  const droppedX = useSharedValue(-1), droppedY = useSharedValue(-1);
  useEffect(() => {
    if (Math.abs(droppedX.get() - homeX) < 2 && Math.abs(droppedY.get() - homeY) < 2) return;
    x.set(homeX);
    top.set(homeY);
  }, [homeX, homeY, x, top, droppedX, droppedY]);
  useEffect(() => {
    // It appears each time the in-delivery list opens (tens of times a day): quick and quiet, from 0.9, no bounce.
    appear.set(motion ? withTiming(1, { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) }) : 1);
  }, [appear, motion]);
  useEffect(() => {
    fill.set(motion ? withTiming(progress, { duration: 500, easing: Easing.out(Easing.cubic) }) : progress);
  }, [progress, motion, fill]);

  const tick = useCallback((kind: "select" | "success") => {
    if (!prefs.haptics || !native) return;
    void (kind === "success" ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.selectionAsync()).catch(() => {});
  }, [prefs.haptics]);
  // Loaded: a short shake when it appears, then twice more 7 s apart — enough to be noticed, not a noise the captain
  // learns to ignore. More products to prepare start it again. Ready: the products hop out and the bubble jumps once.
  const was = useRef(ready);
  const [loadKey, setLoadKey] = useState(0);
  const lastTotal = useRef(total);
  useEffect(() => {
    if (total > lastTotal.current) queueMicrotask(() => setLoadKey((k) => k + 1));
    lastTotal.current = total;
  }, [total]);
  useEffect(() => {
    let shakes = 0;
    const shake = () => {
      if (!motion || held.get() || shakes >= 3) return;
      shakes += 1;
      tilt.set(withSequence(
        withTiming(-11, { duration: 70 }),
        withRepeat(withTiming(11, { duration: 120 }), 4, true),
        withTiming(0, { duration: 80, easing: Easing.out(Easing.quad) }),
      ));
    };
    if (ready) {
      items.set(motion ? withTiming(0, { duration: 260, easing: EASE_OUT }) : 0);
      if (!was.current) {
        if (motion) hop.set(withSequence(withTiming(-14, { duration: 180, easing: Easing.out(Easing.quad) }), withSpring(0, { duration: 500, dampingRatio: 0.45 })));
        tick("success");
      }
      was.current = ready;
      return;
    }
    was.current = ready;
    items.set(motion ? withSpring(1, { duration: 450, dampingRatio: 0.6 }) : 1);
    const first = setTimeout(shake, 600);
    const every = setInterval(shake, 7000);
    return () => { clearTimeout(first); clearInterval(every); cancelAnimation(tilt); tilt.set(0); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tick reads preferences; the shake schedule follows the state only.
  }, [ready, motion, items, hop, tilt, held, loadKey]);

  // The first time it appears, a small label says it can be moved.
  const [hint, setHint] = useState(false);
  const seen = useRef(onHintSeen);
  useEffect(() => { seen.current = onHintSeen; }, [onHintSeen]);
  useEffect(() => {
    if (!showHint) return;
    const on = setTimeout(() => setHint(true), 900);
    const off = setTimeout(() => { setHint(false); seen.current(); }, 4800);
    return () => { clearTimeout(on); clearTimeout(off); };
  }, [showHint]);

  // The gesture is built once per layout: a new gesture object on every parent render would cut a drag short. It reports
  // what happened through a state setter (stable), and this effect answers with the latest props, once per event.
  const [event, setEvent] = useState<{ n: number; kind: "open" | "place"; left?: boolean; at?: number } | null>(null);
  const handled = useRef(0);
  useEffect(() => {
    if (!event || handled.current === event.n) return;
    handled.current = event.n;
    if (event.kind === "open") onOpen();
    else onPlace(event.left ? "left" : "right", ((event.at ?? maxY) - minY) / (maxY - minY));
  }, [event, onOpen, onPlace, minY, maxY]);
  const report = useCallback((kind: "open" | "place", left?: boolean, at?: number) => {
    setEvent((e) => ({ n: (e?.n || 0) + 1, kind, left, at }));
  }, []);
  const select = useCallback(() => tick("select"), [tick]);
  // Two gestures race for the touch, and neither is activated by hand: a release that hardly moved is a tap that opens the
  // basket; a finger that travels a few points is a drag. (On Android a gesture cannot be activated from its own
  // touch-down: the touch reaches it before it has begun and the activation is dropped. The earlier single hand-activated
  // drag therefore never started there, and a tap never opened the basket.)
  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(10)
      .onBegin((e) => {
        downX.set(e.absoluteX);
        downY.set(e.absoluteY);
        held.set(1);
        cancelAnimation(tilt);
        tilt.set(motion ? withTiming(0, { duration: 80 }) : 0);
        press.set(motion ? withTiming(0.92, { duration: 90 }) : 1);
        startX.set(x.get());
        startY.set(top.get());
      })
      .onStart((e) => {
        // Caught while still landing (it moved since the touch): stop the landing and drag from where it is now, not from
        // where the finger first touched. Otherwise it catches up with the finger as usual.
        if (Math.abs(x.get() - startX.get()) > 1 || Math.abs(top.get() - startY.get()) > 1) {
          cancelAnimation(x);
          cancelAnimation(top);
          startX.set(x.get() - (e.absoluteX - downX.get()));
          startY.set(top.get() - (e.absoluteY - downY.get()));
        }
        press.set(motion ? withTiming(1, { duration: 120 }) : 1);
        lift.set(motion ? withTiming(1, { duration: 140 }) : 1);
        scheduleOnRN(select);
      })
      .onUpdate((e) => {
        x.set(startX.get() + e.absoluteX - downX.get());
        top.set(Math.max(minY - 40, Math.min(maxY + 40, startY.get() + e.absoluteY - downY.get())));
      })
      .onEnd((e) => {
        // The nearest side wins, unless the finger threw it across. A cancelled drag lands the same way, never mid-screen.
        const toLeft = x.get() + e.velocityX * 0.15 + SIZE / 2 < width / 2;
        const toX = toLeft ? leftX : rightX;
        const toY = Math.max(minY, Math.min(maxY, top.get() + e.velocityY * 0.08));
        // The screen edge is a wall: a hard throw lands with the finger's speed but never past it.
        x.set(motion ? withSpring(toX, { duration: 450, dampingRatio: 0.75, velocity: e.velocityX, overshootClamping: true }) : toX);
        top.set(motion ? withSpring(toY, { duration: 450, dampingRatio: 0.8, velocity: e.velocityY, overshootClamping: true }) : toY);
        lift.set(motion ? withTiming(0, { duration: 180 }) : 0);
        droppedX.set(toX);
        droppedY.set(toY);
        scheduleOnRN(report, "place", toLeft, toY);
      })
      .onFinalize(() => {
        held.set(0);
        press.set(motion ? withTiming(1, { duration: 140 }) : 1);
      });
    // A tap may rest on the bubble a little (a captain in a hurry presses, not taps), but it fails as soon as the finger
    // travels further than the drag needs to start.
    const tap = Gesture.Tap()
      .maxDistance(12)
      .maxDuration(900)
      .onEnd((_e, success) => {
        if (success) scheduleOnRN(report, "open");
      });
    return Gesture.Race(pan, tap);
  }, [motion, width, minY, maxY, leftX, rightX, x, top, startX, startY, downX, downY, lift, press, tilt, held, droppedX, droppedY, report, select]);

  const bubble = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: top.get() + hop.get() },
      { scale: (0.9 + 0.1 * appear.get()) * press.get() * (1 + lift.get() * 0.12) },
      { rotate: tilt.get() + "deg" },
    ],
    opacity: appear.get(),
    shadowOpacity: 0.16 + lift.get() * 0.16,
    elevation: 8 + lift.get() * 8,
  }));
  // The ring around the bubble fills as products are prepared.
  const r = SIZE / 2 - 3, c = 2 * Math.PI * r;
  const ring = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - fill.get()) }));
  // Products peek over the rim while the basket is loaded, and drop out of sight when it is ready.
  // Hidden values sit fully below the rim (y 19); loaded, each peeks a little, never over the handle's arc.
  const bottle = useAnimatedProps(() => ({ y: 25 - 11 * items.get() }));
  const jar = useAnimatedProps(() => ({ cy: 29 - 12.5 * items.get() }));
  const tube = useAnimatedProps(() => ({ y: 25 - 10 * items.get() }));
  const hintStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() + (x.get() < width / 2 ? SIZE + 8 : -158) }, { translateY: top.get() + 14 }] }));

  const ink = ready ? colors.green : colors.accent;
  return (
    <>
      {hint && (
        <Animated.View pointerEvents="none" testID="basket-hint" style={[{ position: "absolute", left: 0, top: 0, width: 150 }, hintStyle]}>
          <View style={{ backgroundColor: colors.navy, borderRadius: 14, paddingVertical: 7, paddingHorizontal: 10 }}>
            <Text style={{ color: "#FFFAF0", fontSize: 12, lineHeight: 18, textAlign: "center" }}>اسحبني لأي مكان</Text>
          </View>
        </Animated.View>
      )}
      <GestureDetector gesture={gesture}>
        <Animated.View
          testID="basket-button"
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint="يفتح سلة التجهيز. يمكن سحبها إلى أي مكان، أو نقلها من قائمة الإجراءات."
          // A single-pointer alternative to dragging (WCAG 2.5.7): move it with the screen reader's actions.
          accessibilityActions={[
            { name: "activate", label: "فتح السلة" },
            { name: "moveSide", label: side === "left" ? "انقلها إلى اليمين" : "انقلها إلى اليسار" },
            { name: "moveUp", label: "انقلها للأعلى" },
            { name: "moveDown", label: "انقلها للأسفل" },
          ]}
          onAccessibilityAction={(e) => {
            const at = Math.max(0, Math.min(1, y));
            if (e.nativeEvent.actionName === "moveSide") onPlace(side === "left" ? "right" : "left", at);
            else if (e.nativeEvent.actionName === "moveUp") onPlace(side, Math.max(0, at - 0.25));
            else if (e.nativeEvent.actionName === "moveDown") onPlace(side, Math.min(1, at + 0.25));
            else onOpen();
          }}
          style={[{ position: "absolute", left: 0, top: 0, width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: colors.paper,
            alignItems: "center", justifyContent: "center", shadowColor: colors.shadow, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }, bubble]}
        >
          <Svg width={SIZE} height={SIZE} style={{ position: "absolute" }}>
            <Circle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke={colors.soft} strokeWidth={4} fill="none" />
            <ACircle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke={ink} strokeWidth={4} fill="none" strokeLinecap="round"
              strokeDasharray={`${c} ${c}`} animatedProps={ring} transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`} />
          </Svg>
          {/* The NatureCare basket, back to front: the handle, the products, then the woven body and rim that hide
              their lower part. */}
          <Svg width={38} height={38} viewBox="0 0 48 48">
            <Path d="M12.5 21 C12.5 7.5, 35.5 7.5, 35.5 21" stroke={colors.accent} strokeWidth={3.2} strokeLinecap="round" fill="none" />
            <ARect x={12.5} width={6} height={12} rx={2.2} fill="#F3DFB0" stroke={colors.accent} strokeWidth={1.2} animatedProps={bottle} />
            <ACircle cx={24} r={4.6} fill={colors.green} animatedProps={jar} />
            <ARect x={29.5} width={5.5} height={11} rx={2} fill={colors.warning} animatedProps={tube} />
            <Path d="M7 22 H41 L37.4 38.6 A4 4 0 0 1 33.5 41.8 H14.5 A4 4 0 0 1 10.6 38.6 Z" fill={colors.action} />
            <Path d="M17 26 V38 M24 26 V39 M31 26 V38" stroke="rgba(255,255,255,.28)" strokeWidth={1.6} strokeLinecap="round" />
            <Path d="M10 30.5 H38" stroke="rgba(255,255,255,.2)" strokeWidth={1.4} />
            <Rect x={5} y={19} width={38} height={5} rx={2.5} fill={colors.navy} />
          </Svg>
          <View style={{ position: "absolute", top: -2, right: -2, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5,
            alignItems: "center", justifyContent: "center", backgroundColor: ready ? colors.action : colors.accent, borderWidth: 2, borderColor: colors.paper }}>
            {ready ? <Icon name="check" size={12} color="#fff" /> : (
              <Text style={{ color: colors.onAccent, fontSize: 11, lineHeight: 16, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{remaining}</Text>
            )}
          </View>
        </Animated.View>
      </GestureDetector>
    </>
  );
}
