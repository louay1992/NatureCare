// The golden leaf of the ring: the same one that hangs on the phone's page over the lock. It swings once when it arrives and with every
// `beat` (a tone he listens to), from the thread it hangs on, and comes to rest by itself in 1.3 s. Reduced motion: it hangs still.
import React, { useEffect, useId, useState } from "react";
import { Animated } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { ease, native } from "./motion";
import { useReduceMotion } from "./theme";

const TURNS: [number, number][] = [[9, 156], [-7, 260], [4, 299], [-2, 273], [0, 312]];

export function RingLeaf({ height = 84, beat = 0, still = false }: { height?: number; beat?: number; /** A mark in a small place, which never moves. */ still?: boolean }) {
  const reduced = useReduceMotion() || still;
  const [turn] = useState(() => new Animated.Value(0));
  const id = "leaf" + useId().replace(/:/g, "");
  useEffect(() => {
    if (reduced) { turn.setValue(0); return; }
    const run = Animated.sequence([Animated.delay(beat ? 0 : 420),
      ...TURNS.map(([toValue, ms]) => Animated.timing(turn, { toValue, duration: ms, easing: ease.inOut, useNativeDriver: native, isInteraction: false }))]);
    run.start();
    return () => run.stop();
  }, [beat, reduced, turn]);
  const thread = height / 2 + 24;
  return (
    <Animated.View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={{ width: height * 0.46, height, transform: [{ translateY: -thread }, { rotate: turn.interpolate({ inputRange: [-90, 90], outputRange: ["-90deg", "90deg"] }) }, { translateY: thread }] }}>
      <Svg width={height * 0.46} height={height} viewBox="0 0 46 100">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFE9B4" /><Stop offset="0.5" stopColor="#EFC66C" /><Stop offset="1" stopColor="#C98E2F" />
          </LinearGradient>
        </Defs>
        <Path d="M23 1C39 22 46 46 41 68 38 82 31 92 23 99 15 92 8 82 5 68 0 46 7 22 23 1Z" fill={`url(#${id})`} />
        {!still && <Path d="M23 9C24 36 24 64 23 92" stroke="#FFF6DC" strokeOpacity={0.75} strokeWidth={1.4} strokeLinecap="round" fill="none" />}
      </Svg>
    </Animated.View>
  );
}
