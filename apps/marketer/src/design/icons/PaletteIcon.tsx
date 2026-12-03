// «مظهر التطبيق» (brief §8): a palette with four dots; the gold one marks the colours she applied.
//   enter (once per visit) → the gold dot travels along the dots from the reading start (right) and settles on hers
//                            (≤ 460 ms).
//   press                  → the dots press in a little (110 / 170 ms).
//   colours applied        → the gold dot travels from the old colours' dot to the new one through the dots between
//                            (one glide, ≤ 450 ms) and settles. Only for applied colours, never for a preview.
//   reduced motion         → the gold dot stands on the applied colours.
// The palette's ink is the theme's own, so it changes with the colours and stays readable on every theme.
import React, { useEffect, useRef } from "react";
import { Circle, Path } from "react-native-svg";
import { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { familyStroke, tintOpacity } from "./glyphs";
import { palette as drawing } from "./glyphs-account";
import { dotPath } from "./account-states";
import { IconFrame, Part, ease, glide, halt, later, sequence } from "./parts";
import { press, release, useLatest, useRowIcon, type RowIconProps } from "./account-kit";

const dots = drawing.dots;
/** The dot's place along the arc (a fractional index) as a point. Runs on the UI thread. */
function along(t: number) {
  "worklet";
  const i = Math.max(0, Math.min(dots.length - 2, Math.floor(t)));
  const f = Math.max(0, Math.min(1, t - i));
  return [dots[i][0] + (dots[i + 1][0] - dots[i][0]) * f, dots[i][1] + (dots[i + 1][1] - dots[i][1]) * f];
}

export function PaletteIcon(props: RowIconProps & { theme: string; dot: number }) {
  const { size = 20, color, theme, dot, testID } = props;
  const palette = usePalette();
  const at = useSharedValue(dot);
  const settle = useSharedValue(1);
  const dab = useSharedValue(1);
  const shown = useSharedValue(1);
  const all = [at, settle, dab, shown];
  const dotNow = useLatest(dot);
  // One glide along the arc (passing the dots between), then a small settle: ≤ 450 ms whatever the distance.
  const travel = (from: number, to: number, wait = 0) => {
    const stops = dotPath(from, to);
    halt(at, settle);
    at.set(from);
    at.set(later(wait, stops.length === 3 && stops[0] === stops[2] ? sequence(glide(stops[1], 140), ease(to, 160)) : glide(to, 320)));
    settle.set(later(wait + 260, sequence(ease(1.16, 80), ease(1, 110))));
  };
  const { reduced, when } = useRowIcon(props, {
    pre: () => { halt(...all); at.set(3); shown.set(0); dab.set(1); settle.set(1); },
    enter: (delay) => {
      halt(...all);
      shown.set(later(delay, ease(1, 140)));
      const from = dotNow.current === 3 ? 2 : 3;
      travel(from, dotNow.current, delay);
    },
    rest: () => { halt(...all); at.set(dotNow.current); settle.set(1); dab.set(1); shown.set(1); },
    press: () => { halt(dab); dab.set(ease(0.82, press)); },
    release: () => { dab.set(ease(1, release)); },
  }, 460);

  // Applied colours changed: travel from the old dot to the new one (out and back when both share a dot).
  const previous = useRef({ theme, dot });
  useEffect(() => {
    const from = previous.current;
    previous.current = { theme, dot };
    if (from.theme === theme) return;
    if (reduced) { halt(at, settle); at.set(dot); settle.set(1); return; }
    when(() => travel(from.dot, dot));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, dot, reduced]);

  const travellerStyle = useAnimatedStyle(() => {
    const [x, y] = along(at.get());
    return { opacity: shown.get(), transform: [{ translateX: ((x - dots[0][0]) * size) / 24 }, { translateY: ((y - dots[0][1]) * size) / 24 }, { scale: settle.get() }] };
  });
  const dabStyle = useAnimatedStyle(() => ({ transform: [{ scale: dab.get() }] }));
  const r = drawing.dotRadius;
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin="50% 50%" style={dabStyle}>
        <Path d={drawing.outline} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
        {dots.map(([x, y]) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={color} />)}
      </Part>
      <Part size={size} origin={`${(dots[0][0] / 24) * 100}% ${(dots[0][1] / 24) * 100}%`} style={travellerStyle}>
        <Circle cx={dots[0][0]} cy={dots[0][1]} r={drawing.travellerRadius} fill={palette.gold} stroke={color} strokeWidth={1.1} />
      </Part>
    </IconFrame>
  );
}
