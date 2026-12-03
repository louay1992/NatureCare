// The small glyphs that sit beside the account icons, kept in the family's stroke and rhythm (brief §10, §8):
//   ChevronGlyph — the rows' chevron (forward, to the left in Arabic): on press it leans 1.2 units toward where the
//                  row leads and comes back (110 / 170 ms). Never moves on its own.
//   SwitchMark   — the switch knob's mark: turning on draws the check (200 ms), turning off brings the dash in from the
//                  centre (160 ms). It follows the switch's real value only. Reduced motion: the mark swaps still.
import React, { useEffect, useRef } from "react";
import { Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { dash } from "./glyphs";
import { chevron, switchMarks } from "./glyphs-account";
import { IconFrame, Part, ease, halt } from "./parts";
import { press, release } from "./account-kit";
import { useIconMotion } from "./runtime";

export function ChevronGlyph({ size = 18, color, pressed = false, testID = "brand-chevron" }: { size?: number; color: string; pressed?: boolean; testID?: string }) {
  const { reduced } = useIconMotion();
  const lean = useSharedValue(0);
  const was = useRef(false);
  useEffect(() => {
    if (reduced) { halt(lean); lean.set(0); return; }
    if (pressed) { was.current = true; halt(lean); lean.set(ease(-1.2, press)); }
    else if (was.current) { was.current = false; lean.set(ease(0, release)); }
  }, [pressed, reduced, lean]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: (lean.get() * size) / 24 }] }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} style={style}>
        <Path d={chevron} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Part>
    </IconFrame>
  );
}

const Mark = Animated.createAnimatedComponent(Path);

export function SwitchMark({ on, size = 13, color, offColor }: { on: boolean; size?: number; color: string; offColor: string }) {
  const { reduced } = useIconMotion();
  const check = useSharedValue(on ? 1 : 0);
  const minus = useSharedValue(on ? 0 : 1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    halt(check, minus);
    if (reduced) { check.set(on ? 1 : 0); minus.set(on ? 0 : 1); return; }
    check.set(on ? ease(1, 200) : ease(0, 110));
    minus.set(on ? ease(0, 110) : ease(1, 160));
  }, [on, reduced, check, minus]);
  const d = dash(switchMarks.checkLength);
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: d.hidden * (1 - check.get()), opacity: Math.min(1, check.get() * 6) }));
  const minusStyle = useAnimatedStyle(() => ({ opacity: minus.get(), transform: [{ scaleX: 0.3 + 0.7 * minus.get() }] }));
  return (
    <IconFrame size={size} testID={on ? "brand-switch-on" : "brand-switch-off"}>
      <Part size={size}>
        <Mark d={switchMarks.check} stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={d.array} strokeDashoffset={on ? 0 : d.hidden} animatedProps={checkProps} />
      </Part>
      <Part size={size} origin="50% 50%" style={minusStyle}>
        <Path d={switchMarks.minus} stroke={offColor} strokeWidth={2.4} strokeLinecap="round" />
      </Part>
    </IconFrame>
  );
}
