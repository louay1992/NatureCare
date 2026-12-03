// The two other rows of «أرباحي», drawn in the family so the group reads as one set (no motion of their own beyond
// the row's entrance and press):
//   «NatureCare Plus» (GiftIcon)        enter → the lid settles onto the box (≤ 420 ms) | press → the lid lifts a little.
//   «ربح الطلبات الجارية» (TrendIcon)   enter → the rising line is drawn from its gold start, then its arrow (≤ 460 ms).
//   reduced motion → still.
import React from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { dash, familyStroke, tintOpacity } from "./glyphs";
import { gift, trend } from "./glyphs-account";
import { IconFrame, Part, ease, halt, later } from "./parts";
import { press, release, useRowIcon, type RowIconProps } from "./account-kit";

export function GiftIcon(props: RowIconProps) {
  const { size = 20, color, testID } = props;
  const palette = usePalette();
  const lid = useSharedValue(0);
  const body = useSharedValue(1);
  useRowIcon(props, {
    pre: () => { halt(lid, body); lid.set(-1.6); body.set(0.94); },
    enter: (delay) => { halt(lid, body); body.set(later(delay, ease(1, 260))); lid.set(later(delay + 100, ease(0, 320))); },
    rest: () => { halt(lid, body); lid.set(0); body.set(1); },
    press: () => { halt(lid); lid.set(ease(-0.9, press)); },
    release: () => { lid.set(ease(0, release)); },
  }, 420);
  const lidStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (lid.get() * size) / 24 }] }));
  const bodyStyle = useAnimatedStyle(() => ({ transform: [{ scale: body.get() }] }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin="50% 88%" style={bodyStyle}>
        <Path d={gift.body} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
        <Path d={gift.ribbon} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" />
      </Part>
      <Part size={size} style={lidStyle}>
        <Path d={gift.lid} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
        <Path d={gift.bow} stroke={color} strokeWidth={1.4} strokeLinejoin="round" fill={palette.gold} />
      </Part>
    </IconFrame>
  );
}

const Drawn = Animated.createAnimatedComponent(Path);

export function TrendIcon(props: RowIconProps) {
  const { size = 20, color, testID } = props;
  const palette = usePalette();
  const line = useSharedValue(1);
  const head = useSharedValue(1);
  useRowIcon(props, {
    pre: () => { halt(line, head); line.set(0); head.set(0); },
    enter: (delay) => { halt(line, head); line.set(later(delay, ease(1, 320))); head.set(later(delay + 240, ease(1, 220))); },
    rest: () => { halt(line, head); line.set(1); head.set(1); },
  }, 460);
  const l = dash(trend.lineLength), h = dash(trend.headLength);
  const lineProps = useAnimatedProps(() => ({ strokeDashoffset: l.hidden * (1 - line.get()), opacity: Math.min(1, line.get() * 8) }));
  const headProps = useAnimatedProps(() => ({ strokeDashoffset: h.hidden * (1 - head.get()), opacity: Math.min(1, head.get() * 8) }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        <Drawn d={trend.line} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={l.array} strokeDashoffset={0} animatedProps={lineProps} />
        <Drawn d={trend.head} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={h.array} strokeDashoffset={0} animatedProps={headProps} />
        <Circle cx={trend.start.cx} cy={trend.start.cy} r={trend.start.r} fill={palette.gold} />
      </Part>
    </IconFrame>
  );
}
