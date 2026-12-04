// The eye of «إخفاء المبالغ» (brief §8), drawn in phase 1 for the style preview; phase 2 wires it to the real setting.
// The lid closes (the open eye folds to a line), the hiding stroke is drawn over the shut eye; opening reverses it. The screen hides
// amounts the moment the setting changes, before and independently of this motion.
import React, { useEffect, useRef } from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { dash, eye, familyStroke, tintOpacity } from "./glyphs";
import { iconTiming } from "./tokens";
import { IconFrame, Part, ease, glide, halt, later } from "./parts";
import { useIconMotion } from "./runtime";

const Slash = Animated.createAnimatedComponent(Path);

export function EyeGlyph({ closed, size = 20, color, halo, delay = 0, testID, pressed = false, entrance, pre = false }: {
  closed: boolean; size?: number; color: string; halo: string; delay?: number; testID?: string;
  /** The «إخفاء المبالغ والأرباح» row (phase 2): the finger on the row, and the row's entrance once per visit (from a
   *  nearly shut lid it opens, or closes and draws its line when the amounts are hidden). */
  pressed?: boolean; entrance?: { seq: number; delay: number }; pre?: boolean;
}) {
  const { reduced, active } = useIconMotion();
  // 0 = open, 1 = hidden. The lid closes in the first 40 % (the almond folds to a line and the pupil goes), the hiding
  // stroke is drawn from 30 %, and the almond comes back behind it in full ink (the halo keeps the line apart): hiding is
  // a state she chose, so the shut eye is one ink like the muted bell beside it, never faded like a disabled row.
  const lid = useSharedValue(closed ? 1 : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    halt(lid);
    lid.set(reduced || !active ? (closed ? 1 : 0) : later(delay, glide(closed ? 1 : 0, iconTiming.stateLong - 60)));
  }, [closed, reduced, active, delay, lid]);
  useEffect(() => () => halt(lid), [lid]);
  const closedNow = useRef(closed);
  React.useLayoutEffect(() => { closedNow.current = closed; });
  React.useLayoutEffect(() => {
    if (pre && !reduced) { halt(lid); lid.set(0.3); }
  }, [pre, reduced, lid]);
  useEffect(() => {
    if (!entrance) return;
    halt(lid);
    const end = closedNow.current ? 1 : 0;
    lid.set(entrance.delay < 0 || reduced || !active ? end : later(entrance.delay, glide(end, 380)));
    // The entrance follows its own sequence number only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrance?.seq]);
  const squint = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    squint.set(ease(pressed ? 0.8 : 1, pressed ? iconTiming.press : iconTiming.release));
  }, [pressed, reduced, squint]);
  const almond = useAnimatedStyle(() => {
    const t = lid.get();
    const fold = t < 0.4 ? 1 - (t / 0.4) * 0.88 : 0.12 + ((t - 0.4) / 0.6) * 0.88;
    return { transform: [{ scaleY: fold }] };
  });
  const pupil = useAnimatedStyle(() => {
    const t = Math.min(1, lid.get() / 0.3);
    return { opacity: 1 - t, transform: [{ scale: (1 - 0.4 * t) * squint.get() }] };
  });
  const slashDash = dash(eye.slashLength);
  const slash = useAnimatedProps(() => ({ strokeDashoffset: slashDash.hidden * (1 - Math.min(1, Math.max(0, (lid.get() - 0.3) / 0.6))) }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin="50% 50%" style={almond}>
        <Path d={eye.outline} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
      </Part>
      <Part size={size} origin="50% 50%" style={pupil}>
        <Circle cx={eye.pupil.cx} cy={eye.pupil.cy} r={eye.pupil.r} stroke={color} strokeWidth={familyStroke - 0.2} fill={color} fillOpacity={tintOpacity} />
      </Part>
      <Part size={size}>
        <Slash d={eye.slash} stroke={halo} strokeWidth={4.2} strokeLinecap="round" strokeDasharray={slashDash.array}
          strokeDashoffset={closed ? 0 : slashDash.hidden} animatedProps={slash} />
        <Slash d={eye.slash} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeDasharray={slashDash.array}
          strokeDashoffset={closed ? 0 : slashDash.hidden} animatedProps={slash} />
      </Part>
    </IconFrame>
  );
}

/** Preview only: blinks shut and open again once per new `demo` number. */
export function EyeDemo({ demo, size, color, halo, delay = 0 }: { demo: number; size?: number; color: string; halo: string; delay?: number }) {
  const [closed, setClosed] = React.useState(false);
  useEffect(() => {
    if (!demo) return;
    const shut = setTimeout(() => setClosed(true), delay);
    const reopen = setTimeout(() => setClosed(false), delay + iconTiming.state + 520);
    return () => { clearTimeout(shut); clearTimeout(reopen); };
  }, [demo, delay]);
  return <EyeGlyph closed={closed} size={size} color={color} halo={halo} />;
}
