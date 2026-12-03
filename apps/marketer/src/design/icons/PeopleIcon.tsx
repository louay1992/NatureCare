// «العملاء» (brief §8): two people forming one after the other; the front one steps forward on press; a short plus
// when a new customer really joins her list (her first delivered order to a new number).
//   enter (once per visit) → the front person settles, then the second steps in from behind (≤ 440 ms).
//   press                  → the front person steps forward (grows a little about the feet), the other gives way.
//   customer added         → the plus is drawn beside them and the front person hops once (≤ 420 ms), the plus stays a
//                            moment and fades. Several at once, or in one burst, give one plus (at most one per
//                            accountTiming.burst). Reduced motion: the plus shown still.
import React, { useEffect, useRef } from "react";
import { Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { dash, familyStroke, tintOpacity } from "./glyphs";
import { people } from "./glyphs-account";
import { accountTiming, beatAllowed, customersAdded } from "./account-states";
import { IconFrame, Part, ease, halt, later, sequence } from "./parts";
import { holdStill, press, release, useRowIcon, type RowIconProps } from "./account-kit";

const Drawn = Animated.createAnimatedComponent(Path);

export function PeopleIcon(props: RowIconProps & { customers?: readonly string[] }) {
  const { size = 20, color, halo, customers, testID } = props;
  const palette = usePalette();
  const front = useSharedValue(1);
  const frontShown = useSharedValue(1);
  const hop = useSharedValue(0);
  const back = useSharedValue(0);
  const backShown = useSharedValue(1);
  const plus = useSharedValue(0);
  const all = [front, frontShown, hop, back, backShown, plus];
  const { reduced, when, timers } = useRowIcon(props, {
    pre: () => { halt(...all); front.set(0.94); frontShown.set(0); back.set(-2.6); backShown.set(0); hop.set(0); plus.set(0); },
    enter: (delay) => {
      halt(...all);
      frontShown.set(later(delay, ease(1, 160)));
      front.set(later(delay, ease(1, 280)));
      backShown.set(later(delay + 100, ease(1, 180)));
      back.set(later(delay + 100, ease(0, 320)));
    },
    rest: () => { halt(...all); front.set(1); frontShown.set(1); hop.set(0); back.set(0); backShown.set(1); plus.set(0); },
    press: () => { halt(front, back); front.set(ease(1.06, press)); back.set(ease(0.6, press)); },
    release: () => { front.set(ease(1, release)); back.set(ease(0, release)); },
  }, 440);

  const seen = useRef<ReadonlySet<string> | undefined>(undefined);
  const beat = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!customers) return;
    const { added, seen: next } = customersAdded(seen.current, customers);
    seen.current = next;
    if (!added) return;
    // Customers added in one burst give one plus; the plus never restarts for the rest of them.
    const now = Date.now();
    if (!beatAllowed(beat.current, now)) return;
    beat.current = now;
    if (reduced) { holdStill(timers, accountTiming.hold + 300, () => plus.set(1), () => plus.set(0)); return; }
    when(() => {
      timers.clear();
      halt(plus, hop);
      plus.set(ease(1, 240));
      hop.set(sequence(ease(-0.9, 150), ease(0, 230)));
      timers.after(240 + accountTiming.hold, () => plus.set(ease(0, 200)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customers, reduced]);

  const frontStyle = useAnimatedStyle(() => ({ opacity: frontShown.get(), transform: [{ translateY: (hop.get() * size) / 24 }, { scale: front.get() }] }));
  const backStyle = useAnimatedStyle(() => ({ opacity: backShown.get(), transform: [{ translateX: (back.get() * size) / 24 }] }));
  const plusDash = dash(people.plusLength);
  const plusProps = useAnimatedProps(() => ({ strokeDashoffset: plusDash.hidden * (1 - plus.get()), opacity: Math.min(1, plus.get() * 6) }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} style={backStyle}>
        <Path d={people.backHead} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" />
        <Path d={people.backShoulders} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" />
      </Part>
      <Part size={size} origin={people.feet} style={frontStyle}>
        <Path d={people.frontFill} fill={color} fillOpacity={tintOpacity} />
        <Path d={people.frontHead} stroke={color} strokeWidth={familyStroke} fill={color} fillOpacity={tintOpacity} />
        <Path d={people.frontShoulders} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" />
      </Part>
      <Part size={size}>
        <Drawn d={people.plus} stroke={halo} strokeWidth={4} strokeLinecap="round" strokeDasharray={plusDash.array} strokeDashoffset={plusDash.hidden} animatedProps={plusProps} />
        <Drawn d={people.plus} stroke={palette.gold} strokeWidth={2} strokeLinecap="round" strokeDasharray={plusDash.array} strokeDashoffset={plusDash.hidden} animatedProps={plusProps} />
      </Part>
    </IconFrame>
  );
}
