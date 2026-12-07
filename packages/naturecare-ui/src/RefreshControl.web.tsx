// Pull to refresh in the browser (Safari on iPhone, Chrome on Android, in a tab or installed), where react-native-web's
// RefreshControl is a plain View that never calls onRefresh. Drop-in: a ScrollView or FlashList hands it its own style
// and itself as the child, exactly as on the phones.
//
// The journey: at the top of the list, a pull down moves the list with the finger (pull.ts: growing resistance) and a
// mark comes down with it, its arc drawing round as the pull nears the point where letting go refreshes; past it the
// mark fills and pops a little (the phones answer with a haptic; the web has none, so the change is seen). Letting go
// there refreshes: the list rests under the turning mark until the screen's refresh ends (at least PULL_MIN_SPIN), then
// glides back. Letting go earlier glides back at once. A sideways swipe, a tap or a pull from anywhere but the top
// stay the list's own. With reduced motion the list stays put (only the mark shows) and the mark breathes instead of
// turning. The browser's own pull (Chrome's reload) never starts: the page sets overscroll-behavior none.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, View, type RefreshControlProps } from "react-native";
import Svg, { Path } from "react-native-svg";
import { PULL_MAX, PULL_MIN_SPIN, PULL_REST, PULL_TRIGGER, ownsVerticalDrag, pullDistance, pullProgress, startsPull } from "./pull";
import { useReduceMotion, useUITheme } from "./theme";
import { T } from "./internal";
import { ease } from "./motion";

const MARK = 40;

export function RefreshControl({ refreshing, onRefresh, enabled = true, tintColor, title, titleColor, style, children, progressViewOffset = 0 }: RefreshControlProps & { children?: React.ReactNode }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const outer = useRef<React.ComponentRef<typeof View>>(null);
  const pull = useRef(new Animated.Value(0)).current;
  const [spinning, setSpinning] = useState(false);
  const live = useRef({ refreshing, onRefresh, enabled, spinning, reduced, startedAt: 0 });
  useEffect(() => { Object.assign(live.current, { refreshing, onRefresh, enabled, spinning, reduced }); });
  const rest = title ? PULL_REST + 20 : PULL_REST;

  const settle = (to: number, done?: () => void) => {
    Animated.timing(pull, { toValue: to, duration: to ? 180 : 240, easing: ease.out, useNativeDriver: false }).start(() => done?.());
  };

  // The finger, on the page's own touch events (react-native-web's responders cannot stop the browser's scroll).
  useEffect(() => {
    const element = outer.current as unknown as HTMLElement | null;
    if (!element?.addEventListener) return;
    let start: { x: number; y: number } | null = null;
    let pulling = false;
    let distance = 0;
    const atTop = (target: EventTarget | null) => {
      for (let node = target as HTMLElement | null; node && node !== element; node = node.parentElement)
        if (node.scrollTop > 0) return false;
      return true;
    };
    // A touch on a drag surface inside the list (the wallet's gold cord in its header, a slide to confirm) belongs to
    // that surface: its own gesture runs and the list stays put.
    const onDragSurface = (target: EventTarget | null) => {
      for (let node = target as HTMLElement | null; node && node !== element; node = node.parentElement)
        if (node.nodeType === 1 && ownsVerticalDrag(getComputedStyle(node).touchAction)) return true;
      return false;
    };
    const down = (event: TouchEvent) => {
      const state = live.current;
      pulling = false;
      start = null;
      if (!state.enabled || state.spinning || state.refreshing || event.touches.length !== 1 || !atTop(event.target) || onDragSurface(event.target)) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const move = (event: TouchEvent) => {
      if (!start || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!pulling) {
        const verdict = startsPull(touch.clientX - start.x, touch.clientY - start.y);
        if (verdict === "never" || !atTop(event.target)) { start = null; return; }
        if (verdict === "wait") return;
        pulling = true;
        start = { x: touch.clientX, y: touch.clientY };
      }
      if (event.cancelable) event.preventDefault();
      distance = pullDistance(touch.clientY - start.y);
      pull.setValue(distance);
    };
    const up = () => {
      if (!pulling) { start = null; return; }
      pulling = false;
      start = null;
      const state = live.current;
      if (distance >= PULL_TRIGGER && state.onRefresh) {
        state.startedAt = Date.now();
        setSpinning(true);
        settle(state.reduced ? Math.min(distance, rest) : rest);
        state.onRefresh();
      } else settle(0);
      distance = 0;
    };
    element.addEventListener("touchstart", down, { passive: true });
    element.addEventListener("touchmove", move, { passive: false });
    element.addEventListener("touchend", up);
    element.addEventListener("touchcancel", up);
    return () => {
      element.removeEventListener("touchstart", down);
      element.removeEventListener("touchmove", move);
      element.removeEventListener("touchend", up);
      element.removeEventListener("touchcancel", up);
    };
  // pull and rest are stable for the life of the list.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The refresh this pull started ends: the mark keeps turning at least PULL_MIN_SPIN, then the list glides back.
  useEffect(() => {
    if (!spinning || refreshing) return;
    const wait = Math.max(0, live.current.startedAt + PULL_MIN_SPIN - Date.now());
    const timer = setTimeout(() => settle(0, () => setSpinning(false)), wait);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinning, refreshing]);

  const lift = reduced ? null : { transform: [{ translateY: pull }] };
  return (
    <View ref={outer} style={[style, { overflow: "hidden" }]}>
      <Animated.View style={[{ flex: 1 }, lift]}>{children}</Animated.View>
      <PullMark pull={pull} spinning={spinning} reduced={reduced} offset={progressViewOffset} tint={typeof tintColor === "string" ? tintColor : theme.brand}
        title={title} titleColor={typeof titleColor === "string" ? titleColor : theme.inkSoft} theme={theme} />
    </View>
  );
}

function PullMark({ pull, spinning, reduced, offset, tint, title, titleColor, theme }: {
  pull: Animated.Value; spinning: boolean; reduced: boolean; offset: number; tint: string; title?: string; titleColor: string; theme: ReturnType<typeof useUITheme>;
}) {
  // The arc follows the pull in this small view only: the list itself never re-renders while the finger moves.
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const id = pull.addListener(({ value }) => setProgress((current) => {
      const next = Math.round(pullProgress(value) * 40) / 40;
      return next === current ? current : next;
    }));
    return () => pull.removeListener(id);
  }, [pull]);
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!spinning) { turn.stopAnimation(); turn.setValue(0); return; }
    const loop = reduced
      ? Animated.loop(Animated.sequence([
          Animated.timing(turn, { toValue: 1, duration: 700, easing: ease.breathe, useNativeDriver: false }),
          Animated.timing(turn, { toValue: 0, duration: 700, easing: ease.breathe, useNativeDriver: false }),
        ]))
      : Animated.loop(Animated.timing(turn, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: false }));
    loop.start();
    return () => loop.stop();
  }, [spinning, reduced, turn]);
  const ready = spinning || progress >= 1;
  // Crossing the point where letting go refreshes: a small pop (the phones' haptic, seen). Not with reduced motion.
  const pop = useRef(new Animated.Value(1)).current;
  const crossed = progress >= 1 && !spinning;
  useEffect(() => {
    if (reduced) { pop.setValue(1); return; }
    Animated.spring(pop, { toValue: crossed ? 1.08 : 1, speed: 28, bounciness: 9, useNativeDriver: false }).start();
  }, [crossed, reduced, pop]);
  const sweep = spinning ? 0.8 : progress * 0.8;
  const place = {
    opacity: pull.interpolate({ inputRange: [0, 20, PULL_MAX], outputRange: [0, 1, 1], extrapolate: "clamp" }),
    transform: [
      { translateY: pull.interpolate({ inputRange: [0, PULL_MAX], outputRange: [offset - MARK - 4, offset + PULL_MAX - MARK - 4], extrapolate: "clamp" }) },
      { scale: pop },
    ],
  };
  const motion = spinning
    ? reduced ? { opacity: turn.interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] }) } : { transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }
    : { transform: [{ rotate: `${Math.round(progress * 220)}deg` }] };
  return (
    <Animated.View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="pull-refresh"
      style={[{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", gap: 4 }, place]}>
      <View style={{ width: MARK, height: MARK, borderRadius: MARK / 2, alignItems: "center", justifyContent: "center",
        backgroundColor: ready ? theme.brandSoft : theme.surface, borderWidth: 1, borderColor: theme.line,
        boxShadow: "0 6px 16px rgba(10, 40, 24, 0.14)" }}>
        <Animated.View style={motion}>
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Path d={arc(12, 12, 8, sweep)} stroke={tint} strokeWidth={2.4} strokeLinecap="round" fill="none" />
            {!spinning && progress > 0.15 && <Path d={head(12, 12, 8, sweep)} fill={tint} />}
          </Svg>
        </Animated.View>
      </View>
      {!!title && progress > 0.5 && <T size={12} color={titleColor} center fixed>{title}</T>}
    </Animated.View>
  );
}

const point = (cx: number, cy: number, r: number, turn: number) => {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
};
/** A clockwise arc from the top, `turn` of a full circle (0.8 at most, so it never closes into a ring). */
function arc(cx: number, cy: number, r: number, turn: number) {
  const t = Math.max(0.02, Math.min(0.8, turn));
  const [x0, y0] = point(cx, cy, r, 0), [x1, y1] = point(cx, cy, r, t);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${t > 0.5 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
/** The arrowhead at the arc's end, pointing along it. */
function head(cx: number, cy: number, r: number, turn: number) {
  const t = Math.max(0.02, Math.min(0.8, turn));
  const [x, y] = point(cx, cy, r, t);
  const a = t * 2 * Math.PI - Math.PI / 2;
  const along = [-Math.sin(a), Math.cos(a)], out = [Math.cos(a), Math.sin(a)];
  const tip = [x + along[0] * 3.2, y + along[1] * 3.2];
  const l = [x + out[0] * 3, y + out[1] * 3], rr = [x - out[0] * 3, y - out[1] * 3];
  return `M ${tip[0].toFixed(2)} ${tip[1].toFixed(2)} L ${l[0].toFixed(2)} ${l[1].toFixed(2)} L ${rr[0].toFixed(2)} ${rr[1].toFixed(2)} Z`;
}
