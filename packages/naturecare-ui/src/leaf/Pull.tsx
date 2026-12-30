// Fresh data: he draws a page of the bar down, and in the room it leaves the flower of the company opens leaf by leaf under his finger. All 24
// open: letting go fetches, and the flower turns until the answer is here. The rows stay readable all the while.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, View, type GestureResponderEvent } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { useLeaf } from "./colors";
import { DayFlower } from "./Flower";
import { useDew } from "./Ground";
import { springOf, standsAfter } from "./spring";
import { L } from "./text";

export type PullProps = {
  refreshing: boolean; onRefresh: () => void;
  /** It ended with what the captain already had: nothing says that it is new. */ failed?: boolean;
  /** Felt once, when letting go would fetch. */ onArmed?: () => void;
  /** Whether the list stands at its beginning; read when the finger moves. */ atTop: () => boolean;
  /** It is drawn on the green leaf. */ onLeaf?: boolean;
  children: React.ReactNode;
};

/** The page answers less the further it is drawn. */
const band = (over: number, room = 260) => (over <= 0 ? 0 : (1 - 1 / ((over * 0.55) / room + 1)) * room);
const READY = 84, HOLD = 78, FLOWER = 54;

export function PullDown({ refreshing, onRefresh, failed, onArmed, atTop, onLeaf, children }: PullProps) {
  const c = useLeaf(), dew = useDew(), reduced = useReduceMotion();
  const pull = useRef(new Animated.Value(0)).current, turn = useRef(new Animated.Value(0)).current;
  const [open, setOpen] = useState(0), [state, setState] = useState<"" | "run" | "done">("");
  const now = useRef({ onRefresh, onArmed, atTop, failed, busy: refreshing, armed: false, x: 0, y: 0 });
  useEffect(() => { Object.assign(now.current, { onRefresh, onArmed, atTop, failed }); }, [onRefresh, onArmed, atTop, failed]);
  const landing = useRef<() => void>(undefined);
  const settle = useMemo(() => (to: number) => {
    landing.current?.();
    landing.current = reduced ? landRun(Animated.timing(pull, { toValue: to, duration: 120, useNativeDriver: native, isInteraction: false }), () => pull.setValue(to), 120)
      : landRun(Animated.spring(pull, { toValue: to, ...springOf("fold"), useNativeDriver: native, isInteraction: false }), () => pull.setValue(to), standsAfter("fold"));
  }, [pull, reduced]);
  useEffect(() => () => landing.current?.(), []);
  // The app says when it fetches: also when something else asked for it (his finger is then not here, and the page does not move).
  const drawn = useRef(false);
  useEffect(() => {
    const was = now.current.busy;
    now.current.busy = refreshing;
    if (!was || refreshing || !drawn.current) return;
    drawn.current = false;
    const said = !now.current.failed;
    setState(said ? "done" : "");
    if (!said) { setOpen(0); settle(0); return; }
    const timer = setTimeout(() => { settle(0); setOpen(0); setState(""); }, 700);
    return () => clearTimeout(timer);
  }, [refreshing, settle]);
  useEffect(() => {
    if (state !== "run" || reduced) return;
    const run = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1600, easing: Easing.bezier(0.45, 0, 0.55, 1), useNativeDriver: native, isInteraction: false }));
    run.start();
    return () => { run.stop(); turn.setValue(0); };
  }, [state, reduced, turn]);
  const touch = useMemo(() => {
    const travel = (event: GestureResponderEvent) => ({ dx: event.nativeEvent.pageX - now.current.x, dy: event.nativeEvent.pageY - now.current.y });
    const end = (event: GestureResponderEvent | null) => {
      const { armed } = now.current;
      now.current.armed = false;
      if (armed && event) { drawn.current = true; now.current.busy = true; setOpen(24); setState("run"); settle(HOLD); now.current.onRefresh(); }
      else { setOpen(0); settle(0); }
    };
    return {
      // Where the finger went down is kept, and the touch is left to the list and its buttons.
      onStartShouldSetResponderCapture: (event: GestureResponderEvent) => { now.current.x = event.nativeEvent.pageX; now.current.y = event.nativeEvent.pageY; return false; },
      onMoveShouldSetResponderCapture: (event: GestureResponderEvent) => { const { dx, dy } = travel(event); return !now.current.busy && dy > 9 && dy > Math.abs(dx) * 1.4 && now.current.atTop(); },
      onResponderGrant: () => landing.current?.(),
      onResponderMove: (event: GestureResponderEvent) => {
        const y = band(travel(event).dy - 9);
        pull.setValue(y);
        setOpen(Math.max(0, Math.min(24, Math.round(((y - 10) / 74) * 24))));
        const armed = y >= READY;
        if (armed && !now.current.armed) now.current.onArmed?.();
        now.current.armed = armed;
      },
      onResponderRelease: (event: GestureResponderEvent) => end(event),
      onResponderTerminate: () => end(null),
      onResponderTerminationRequest: () => false,
    };
  }, [pull, settle]);
  return (
    <View style={{ flex: 1, minHeight: 0 }} {...touch}>
      <Animated.View pointerEvents="none" testID="pull-indicator" accessibilityLiveRegion="polite" accessibilityLabel={state === "run" ? "جارٍ التحديث" : state === "done" ? "محدّثة الآن" : undefined}
        style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", opacity: pull.interpolate({ inputRange: [0, 34], outputRange: [0, 1], extrapolate: "clamp" }),
          transform: [{ translateY: pull.interpolate({ inputRange: [0, 200], outputRange: [-29, 71], extrapolate: "extend" }) }, { scale: pull.interpolate({ inputRange: [0, 85.5], outputRange: [0.55, 1], extrapolate: "clamp" }) }] }}>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "90deg"] }) }, { scale: turn.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.06, 1] }) }] }}>
          <DayFlower lit={open} size={FLOWER} pale={onLeaf} />
        </Animated.View>
        {state === "done" && <L center size={14} weight={600} color={onLeaf ? dew.soft : c.primary} style={{ position: "absolute", top: FLOWER - 2, width: 200 }}>محدّثة الآن</L>}
      </Animated.View>
      <Animated.View style={{ flex: 1, minHeight: 0, transform: [{ translateY: pull }] }}>{children}</Animated.View>
    </View>
  );
}
