// «تفضيلات العرض» (brief §8): three tracks whose knobs sit at different places; the middle one is gold.
//   enter (once per visit) → the knobs slide in from different distances, one row after another (60 ms), and settle
//                            (≤ 500 ms).
//   press                  → each knob nudges a little, alternating directions (110 / 170 ms).
//   options applied        → only the knob of the group that really changed slides and settles (≤ 440 ms): top for
//                            what she sees, middle for moving around, bottom for the home, tracking and pickups.
//   reduced motion         → still.
import React, { useEffect, useRef } from "react";
import { Circle, Path } from "react-native-svg";
import { useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { familyStroke } from "./glyphs";
import { sliders } from "./glyphs-account";
import { changedKnobs } from "./account-states";
import { IconFrame, Part, ease, glide, halt, later, sequence } from "./parts";
import { press, release, useRowIcon, type RowIconProps } from "./account-kit";

function Knob({ size, value, x, y, fill, color }: { size: number; value: SharedValue<number>; x: number; y: number; fill: string; color: string }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: (value.get() * size) / 24 }] }));
  return <Part size={size} style={style}>
    <Circle cx={x} cy={y} r={sliders.knobRadius} fill={fill} stroke={color} strokeWidth={1.7} />
  </Part>;
}

export function SlidersIcon(props: RowIconProps & { options?: Record<string, unknown> }) {
  const { size = 20, color, halo, options, testID } = props;
  const palette = usePalette();
  const knobs = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const { reduced, when } = useRowIcon(props, {
    pre: () => { halt(...knobs); knobs.forEach((knob, i) => knob.set(sliders.entrance[i])); },
    enter: (delay) => {
      halt(...knobs);
      // Different distances, rows 60 ms apart; a small settle past the place and back.
      knobs.forEach((knob, i) => knob.set(later(delay + i * 60, sequence(glide(-sliders.entrance[i] * 0.06, 300), ease(0, 80)))));
    },
    rest: () => { halt(...knobs); knobs.forEach((knob) => knob.set(0)); },
    press: () => { halt(...knobs); knobs.forEach((knob, i) => knob.set(ease(i % 2 ? 1 : -1, press))); },
    release: () => { knobs.forEach((knob) => knob.set(ease(0, release))); },
  }, 500);

  const previous = useRef<Record<string, unknown> | undefined>(undefined);
  useEffect(() => {
    if (!options) return;
    const moved = changedKnobs(previous.current, options);
    previous.current = options;
    if (!moved.length || reduced) return;
    when(() => {
      moved.forEach((index, order) => {
        const knob = knobs[index];
        halt(knob);
        knob.set(later(order * 60, sequence(glide(sliders.adjust[index], 180), later(40, ease(0, 200)))));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, reduced]);

  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        {sliders.tracks.map((d) => <Path key={d} d={d} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" />)}
      </Part>
      {sliders.knobs.map(([x, y], i) => <Knob key={i} size={size} value={knobs[i]} x={x} y={y} color={color} fill={i === 1 ? palette.gold : halo} />)}
    </IconFrame>
  );
}
