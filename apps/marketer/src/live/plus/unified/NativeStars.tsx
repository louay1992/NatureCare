// The default plate opens with the rewards gallery. Keep Chromium out of this
// path. The metalwork, jewels, glow and comet are transparent layers painted
// from ART.stars in plates.js at rest. Only their transforms change each frame.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type FrameInfo, type SharedValue } from "react-native-reanimated";
import type { Plate } from "./sceneModel";

const images = {
  star: require("../../../../assets/plus/plate-star.webp"),
  orbit: require("../../../../assets/plus/plate-orbit.webp"),
  glow: require("../../../../assets/plus/plate-glow.webp"),
  ray: require("../../../../assets/plus/plate-ray.webp"),
  flash: require("../../../../assets/plus/plate-flash.webp"),
  trail: require("../../../../assets/plus/plate-trail.webp"),
};
function ease(v: number) {
  "worklet";
  return 1 - (1 - Math.min(1, Math.max(0, v))) ** 3;
}
function seed(n: number) {
  const x = Math.sin(n * 612.56 + 39.85) * 1342.97;
  return x - Math.floor(x);
}
const field = Array.from({length: 7}, (_, i) => ({x: seed(i + 4) * 384 - 8, y: seed(i + 195) * 176}));
const rays = Array.from({length: 29}, (_, i) => i);

function Spark({time, i, unit, backdrop = false}: {time: SharedValue<number>; i: number; unit: number; backdrop?: boolean}) {
  const dot = backdrop ? field[i] : null;
  const motion = useAnimatedStyle(() => {
    const t = time.get();
    const f = (i * .618 + t * .09) % 1;
    const a = i * 2.39 + f * .42;
    const d = 76 * (.48 + .65 * f);
    const pulse = Math.sin(f * Math.PI);
    const x = dot ? 0 : (90 + Math.cos(a) * d) * unit;
    const y = dot ? 0 : (89 + Math.sin(a) * d) * unit;
    const radius = dot ? 1.9 + 1.6 * Math.sin(i + 2.6 * t) : (i % 3 === 0 ? 5 : 1.75) * pulse;
    return {
      opacity: dot ? (dot.x > 181 ? .19 : .65) : pulse * .92,
      transform: [{translateX: x}, {translateY: y}, {scale: radius * unit * 3.6 / 20}],
    };
  });
  return <Animated.Image fadeDuration={0} source={dot ? images.flash : images.ray} style={[s.spark,
    dot && {left: `${dot.x / 3.6}%`, top: `${dot.y / 1.8}%`}, motion]}/>;
}

export function NativeStars({options}: {options: Plate}) {
  const {live, reduce, tap, x, y, replay} = options;
  const [unit, setUnit] = useState(1);
  const time = useSharedValue(4);
  const elapsed = useSharedValue(99);
  const waited = useSharedValue(0);
  const previous = useRef({tap, replay});
  const tick = useCallback((info: FrameInfo) => {
    "worklet";
    const dt = waited.get() + Math.min(100, info.timeSincePreviousFrame ?? 16);
    const r = elapsed.get();
    // The slow idle rotation needs 30 Hz. Respond to a touch at display speed.
    if (r >= 2.4 && time.get() >= 2 && dt < 30) { waited.set(dt); return; }
    waited.set(0);
    time.set(time.get() + dt / 1000);
    if (r < 2.4) elapsed.set(r + dt / 1000);
  }, [waited, elapsed, time]);
  const frame = useFrameCallback(tick, false);
  useEffect(() => {
    if (reduce) { time.set(4); elapsed.set(99); }
    else if (previous.current.tap !== tap) elapsed.set(0);
    else if (previous.current.replay !== replay) { time.set(0); elapsed.set(99); }
    previous.current = {tap, replay};
  }, [reduce, replay, tap, time, elapsed]);
  useEffect(() => {
    frame.setActive(live && !reduce);
    return () => frame.setActive(false);
  }, [frame, live, reduce]);
  const star = useAnimatedStyle(() => {
    const t = time.get();
    const b = Math.sin(Math.PI * Math.min(1, elapsed.get() / 2.35));
    const a = -.8 * (1 - ease(t / 1.5)) + .05 * Math.sin(.92 * t) + b * .14;
    return {transform: [{translateY: -unit}, {rotate: `${a}rad`}, {scale: .7 + .3 * ease(t * 1.4)}]};
  });
  const orbit = useAnimatedStyle(() => ({
    transform: [{rotate: `${time.get() * .06 + ease(elapsed.get() / 2.35) * Math.PI * 2}rad`}],
  }));
  const top = useAnimatedStyle(() => ({transform: [{translateX: 90 * unit}, {translateY: 25 * unit},
    {scale: (6 + 4 * Math.sin(2.6 * time.get())) * unit * 3.6 / 20}]}));
  const bottom = useAnimatedStyle(() => ({transform: [{translateX: 136 * unit}, {translateY: 135 * unit},
    {scale: (5 - 3 * Math.sin(2.6 * time.get())) * unit * 3.6 / 20}]}));
  const comet = useAnimatedStyle(() => {
    const r = elapsed.get();
    const u = Math.min(1, r / 1.7);
    return {opacity: r >= 2.35 ? 0 : Math.sin(Math.PI * r / 2.35), transform: [
      {translateX: (x + (u - .39) * 193 - 120) * unit},
      {translateY: (y - 52 * Math.sin(u * Math.PI) + 26 - 78) * unit},
    ]};
  });
  return <>
    {field.map((_, i) => <Spark key={i} i={i} time={time} unit={unit} backdrop/>)}
    <View style={s.slot}>
      <View style={s.art} onLayout={e => setUnit(e.nativeEvent.layout.width / 180)}>
        <Image fadeDuration={0} source={images.glow} style={s.image}/>
        {rays.map(i => <Spark key={i} i={i} time={time} unit={unit}/>)}
        <Animated.View style={[StyleSheet.absoluteFill, star]}>
          <Animated.Image fadeDuration={0} source={images.orbit} style={[s.image, orbit]}/>
          <Image fadeDuration={0} source={images.star} style={s.image}/>
        </Animated.View>
        <Animated.Image fadeDuration={0} source={images.flash} style={[s.spark, top]}/>
        <Animated.Image fadeDuration={0} source={images.flash} style={[s.spark, bottom]}/>
        {tap > 0 && <Animated.Image fadeDuration={0} source={images.trail} style={[s.image, comet]}/>}
      </View>
    </View>
  </>;
}
const s = StyleSheet.create({
  slot: {position: "absolute", left: 0, top: 0, bottom: 0, width: "48%", maxWidth: 215, justifyContent: "center"},
  art: {width: "100%", aspectRatio: 1, overflow: "hidden"},
  image: {position: "absolute", top: 0, left: 0, width: "100%", height: "100%"},
  spark: {position: "absolute", top: 0, left: 0, width: 20, height: 20, marginLeft: -10, marginTop: -10},
});
