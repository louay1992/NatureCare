// One plant of the achievement garden, drawn from gardenArt.ts. Its whole shape follows one shared value, `life`,
// so growing, blooming, a drop of water and a gentle sway all run on the UI thread through useAnimatedProps with no
// React render per frame. The stem is derived once per frame and shared by every shape. A plant only moves when its
// `script` (from ClubGarden) changes: once on arrival and once per real change in points, and a change while she
// watches continues from the current frame.
import React, { memo, useEffect, useMemo } from "react";
import Svg, { Circle, Ellipse, G, Path } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
  type WithTimingConfig,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { EASE_IN_OUT, EASE_OUT } from "../../design/motion";
import {
  bloomAmount,
  budOpacity,
  budPath,
  centerRadius,
  flowerCenter,
  leavesPath,
  petalsOpacity,
  petalsPath,
  pollenOpacity,
  pollenPath,
  seedOpacity,
  stem,
  stemPath,
  stemWidth,
  type Origin,
  type PlantForm,
  type Stem,
} from "./gardenArt";
import { BLOOM_AT, GARDEN_TIMING as T, lifeSegments, NEAR_AT, type PlantScript, type StepCurve } from "./garden";

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

const motion = ReduceMotion.System;
type Curve = NonNullable<WithTimingConfig["easing"]>;
export const stepEasing: Record<StepCurve, Curve> = { out: EASE_OUT, inOut: EASE_IN_OUT, linear: Easing.linear };
const curves = stepEasing;
const timed = (to: number, duration: number, easing: Curve = EASE_OUT) =>
  withTiming(to, { duration, easing, reduceMotion: motion });
// A falling drop accelerates: gravity is a quadratic ease-in, the one place an ease-in is right.
const GRAVITY = Easing.in(Easing.quad);
const near = (life: number) => life >= NEAR_AT * BLOOM_AT && life < 1;

/** The ground the plant stands on. The level celebration draws it under a plant that dims between replays too. */
export const moundEllipse = (origin: Origin) => ({ cx: origin.x, cy: origin.y + 2 * origin.s, rx: 15 * origin.s, ry: 3.2 * origin.s });

export type PlantColors = {
  stem: string; leafFront: string; leafBack: string; vein: string; bud: string; budInner: string;
  petalBack: string; petalFront: string; petalEdge: string; center: string; ghost: string; glow: string;
  water: string; pollen: string; seed: string; mound: string;
};

export const GardenPlant = memo(function GardenPlant({ form, origin, width, height, colors, script, token, reduced, silhouette, faded, onBloom, onStage }: {
  form: PlantForm;
  origin: Origin;
  width: number;
  height: number;
  colors: PlantColors;
  script: PlantScript;
  /** Changing the token plays the script. */
  token: number;
  reduced: boolean;
  /** Draw the bloomed plant's silhouette behind it: what this plant becomes. */
  silhouette: boolean;
  /** A tier further ahead: only its silhouette. */
  faded?: boolean;
  /** Called on the UI clock the moment this plant's pollen bursts (the celebrated tier only). */
  onBloom?: () => void;
  /** Reports the visible stage as it changes (0 seed, 1 sprout, 2 stem, 3 leaves, 4 bud, 5 flower; garden.ts stageOf). */
  onStage?: (stage: number) => void;
}) {
  const settledNear = !script.steps.length && near(script.from);
  const life = useSharedValue(script.from);
  const lean = useSharedValue(0);
  const drop = useSharedValue(0);
  const burst = useSharedValue(0);
  const ring = useSharedValue(settledNear ? 1 : 0);
  const fade = useSharedValue(1);
  const shape = useDerivedValue<Stem>(() => stem(life.get(), lean.get(), form));

  useEffect(() => {
    const all = [life, lean, drop, burst, ring, fade];
    all.forEach(cancelAnimation);
    const steps = script.steps;
    const last = steps.length ? steps[steps.length - 1].to : script.from;
    const settle = steps.length ? steps[steps.length - 1].at + steps[steps.length - 1].ms : 0;
    drop.set(0);
    burst.set(0);
    if (reduced) {
      // Final state; only a plant that changed crossfades in.
      life.set(last); lean.set(0); ring.set(near(last) ? 1 : 0);
      if (steps.length) { fade.set(0.35); fade.set(withTiming(1, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.Never })); }
      else fade.set(1);
      if (script.burst != null) onBloom?.();
      return () => all.forEach(cancelAnimation);
    }
    fade.set(1);
    if (!script.retarget) { life.set(script.from); ring.set(settledNear ? 1 : 0); }
    // A sequence that opens with a wait holds the current value for it instead of starting with withDelay: inside
    // withSequence, on a value that never animated, a leading withDelay plays the sequence's last step during its wait
    // (Reanimated takes it as the previous animation), so the plant jumped to its final state and grew back into it.
    const segments = lifeSegments(script, life.get()), start = life.get();
    const parts = segments.flatMap((seg, i) => i === 0 && seg.wait > 0 && segments.length > 1
      ? [timed(start, seg.wait, Easing.linear), timed(seg.to, seg.ms, curves[seg.curve])]
      : [withDelay(seg.wait, timed(seg.to, seg.ms, curves[seg.curve]))]);
    if (parts.length) life.set(parts.length === 1 ? parts[0] : withSequence(...parts));
    // The gold ring arrives on its own once the growth has settled and leaves if the bud recedes. When the flower
    // opens it is left alone: the (1 - bloom) term retires it as the petals unfold.
    if (last < 1) ring.set(near(last) ? withDelay(settle, timed(1, T.glow)) : timed(0, 160));
    // Lean eases home from wherever it was, then sways or droops if this change calls for it.
    const home = timed(0, 160, EASE_IN_OUT);
    const s = script.sway;
    if (s?.kind === "gain")
      lean.set(withSequence(home, withDelay(Math.max(0, s.at - 160), withSpring(0, { duration: T.sway, dampingRatio: T.swayDamping, velocity: 70, reduceMotion: motion }))));
    else if (s?.kind === "loss")
      lean.set(withSequence(home, withDelay(Math.max(0, s.at - 160), withSequence(timed(-4, 240, EASE_IN_OUT), timed(0, 360, EASE_IN_OUT)))));
    else lean.set(home);
    if (script.drop != null)
      drop.set(withDelay(script.drop, withSequence(
        withTiming(1, { duration: T.fall, easing: GRAVITY, reduceMotion: motion }),
        timed(2, T.splash),
      )));
    // Linear time: the pollen's own distance and gravity curves shape it.
    if (script.burst != null) burst.set(withDelay(script.burst, withTiming(1, { duration: T.burst, easing: Easing.linear, reduceMotion: motion })));
    return () => all.forEach(cancelAnimation);
    // The script plays only when its token changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, reduced]);

  useAnimatedReaction(() => burst.get() > 0, (on, was) => {
    if (on && !was && onBloom) scheduleOnRN(onBloom);
  }, [onBloom]);
  useAnimatedReaction(() => {
    const v = life.get();
    return v >= 1 ? 5 : v >= 0.5 ? 4 : v >= 0.18 ? 3 : v >= 0.08 ? 2 : v > 0 ? 1 : 0;
  }, (stage, was) => {
    if (onStage && stage !== was) scheduleOnRN(onStage, stage);
  }, [onStage]);

  // What it will become, as a quiet silhouette. Static, computed once.
  const outline = useMemo(() => {
    if (!silhouette && !faded) return null;
    const full = stem(1, 0, form);
    return {
      stem: stemPath(full, origin),
      leaves: leavesPath(1, full, form, origin, 1) + leavesPath(1, full, form, origin, -1),
      petals: petalsPath(1, full, form, origin, 0),
    };
  }, [silhouette, faded, form, origin]);

  const stemProps = useAnimatedProps(() => ({ d: stemPath(shape.get(), origin), strokeWidth: stemWidth(life.get()) * origin.s, opacity: life.get() > 0.004 ? 1 : 0 }));
  const backLeaves = useAnimatedProps(() => ({ d: leavesPath(life.get(), shape.get(), form, origin, -1) }));
  const frontLeaves = useAnimatedProps(() => ({ d: leavesPath(life.get(), shape.get(), form, origin, 1) }));
  const veins = useAnimatedProps(() => ({ d: leavesPath(life.get(), shape.get(), form, origin, 1, true) + leavesPath(life.get(), shape.get(), form, origin, -1, true) }));
  const bud = useAnimatedProps(() => ({ d: budPath(life.get(), shape.get(), form, origin), opacity: budOpacity(life.get()) }));
  const budInner = useAnimatedProps(() => ({ d: budPath(life.get(), shape.get(), form, origin, true), opacity: budOpacity(life.get()) * Math.min(1, Math.max(0, (life.get() - 0.58) / 0.2)) }));
  const petalsBack = useAnimatedProps(() => ({ d: petalsPath(life.get(), shape.get(), form, origin, 0), opacity: petalsOpacity(life.get()) }));
  const petalsFront = useAnimatedProps(() => ({ d: petalsPath(life.get(), shape.get(), form, origin, 1), opacity: petalsOpacity(life.get()) }));
  const center = useAnimatedProps(() => {
    const c = flowerCenter(life.get(), shape.get(), form, origin);
    return { cx: c.x, cy: c.y, r: centerRadius(life.get(), form, origin) };
  });
  // Near the next tier the bud wears a soft gold ring. It never pulses.
  const glow = useAnimatedProps(() => {
    const c = flowerCenter(life.get(), shape.get(), form, origin);
    return { cx: c.x, cy: c.y, r: c.r * 1.9 + 2.5 * origin.s, opacity: ring.get() * (1 - bloomAmount(life.get())) };
  });
  const seed = useAnimatedProps(() => ({ opacity: seedOpacity(life.get()) }));
  const crossfade = useAnimatedStyle(() => ({ opacity: fade.get() }));

  return (
    <Animated.View style={crossfade}>
      <Svg width={width} height={height} accessible={false} aria-hidden>
        <Ellipse {...moundEllipse(origin)} fill={colors.mound} />
        {outline && (
          // A soft solid silhouette, like a plant seen through morning mist: quieter behind the growing plant, a
          // little firmer for a tier further ahead.
          <G opacity={faded ? 0.13 : 0.075}>
            <Path d={outline.stem} stroke={colors.ghost} strokeWidth={2.4 * origin.s} strokeLinecap="round" fill="none" />
            <Path d={outline.leaves} fill={colors.ghost} />
            <Path d={outline.petals} fill={colors.ghost} />
          </G>
        )}
        {!faded && <>
          <ACircle cx={origin.x} cy={origin.y + 0.5 * origin.s} r={3 * origin.s} fill={colors.seed} animatedProps={seed} />
          <ACircle fill={colors.glow} fillOpacity={0.14} stroke={colors.glow} strokeOpacity={0.45} strokeWidth={1 * origin.s} animatedProps={glow} />
          <APath fill={colors.leafBack} animatedProps={backLeaves} />
          <APath stroke={colors.stem} strokeLinecap="round" fill="none" animatedProps={stemProps} />
          <APath fill={colors.leafFront} animatedProps={frontLeaves} />
          <APath stroke={colors.vein} strokeWidth={0.8 * origin.s} strokeLinecap="round" fill="none" opacity={0.55} animatedProps={veins} />
          <APath fill={colors.bud} animatedProps={bud} />
          <APath fill={colors.budInner} animatedProps={budInner} />
          {script.burst != null && !reduced && <BloomLight burst={burst} form={form} origin={origin} color={colors.glow} />}
          <APath fill={colors.petalBack} stroke={colors.petalEdge} strokeWidth={0.6 * origin.s} animatedProps={petalsBack} />
          <APath fill={colors.petalFront} stroke={colors.petalEdge} strokeWidth={0.5 * origin.s} animatedProps={petalsFront} />
          <ACircle fill={colors.center} animatedProps={center} />
          {script.drop != null && !reduced && <Drop drop={drop} shape={shape} origin={origin} color={colors.water} />}
          {script.burst != null && !reduced && <Pollen burst={burst} form={form} origin={origin} color={colors.pollen} />}
        </>}
      </Svg>
    </Animated.View>
  );
});

/** A water drop that falls onto the top of the plant, then a ring spreads where it landed. */
function Drop({ drop, shape, origin, color }: { drop: SharedValue<number>; shape: SharedValue<Stem>; origin: Origin; color: string }) {
  const body = useAnimatedProps(() => {
    const t = drop.get(), s = shape.get();
    const x = origin.x + s.tx * origin.s, land = origin.y - (s.H + 4) * origin.s;
    const y = -6 + (land + 6) * Math.min(1, t);
    const r = 3.2 * origin.s;
    return {
      d: `M${x} ${y - r * 2.2} C${x + r * 0.4} ${y - r * 1.2} ${x + r} ${y - r * 0.5} ${x + r} ${y} A${r} ${r} 0 1 1 ${x - r} ${y} C${x - r} ${y - r * 0.5} ${x - r * 0.4} ${y - r * 1.2} ${x} ${y - r * 2.2}Z`,
      opacity: t <= 0 || t >= 1 ? 0 : 0.9,
    };
  });
  const ring = useAnimatedProps(() => {
    const t = Math.max(0, drop.get() - 1), s = shape.get();
    return { cx: origin.x + s.tx * origin.s, cy: origin.y - (s.H + 2) * origin.s, r: (3 + 11 * t) * origin.s, opacity: t > 0 && t < 1 ? (1 - t) * 0.7 : 0 };
  });
  return <>
    <APath fill={color} animatedProps={body} />
    <ACircle fill="none" stroke={color} strokeWidth={1.2 * origin.s} animatedProps={ring} />
  </>;
}

/** A soft gold light that opens behind the new flower and fades (distance eased, time linear). */
function BloomLight({ burst, form, origin, color }: { burst: SharedValue<number>; form: PlantForm; origin: Origin; color: string }) {
  const c = useMemo(() => flowerCenter(1, stem(1, 0, form), form, origin), [form, origin]);
  const props = useAnimatedProps(() => {
    const t = burst.get();
    return { r: (8 + 26 * (1 - (1 - t) * (1 - t))) * origin.s, opacity: t <= 0 || t >= 1 ? 0 : 0.3 * (1 - t) * (1 - t) };
  });
  return <ACircle cx={c.x} cy={c.y} fill={color} animatedProps={props} />;
}

/** Eight grains of gold pollen from the newly opened flower, drawn as one path. */
function Pollen({ burst, form, origin, color }: { burst: SharedValue<number>; form: PlantForm; origin: Origin; color: string }) {
  const c = useMemo(() => flowerCenter(1, stem(1, 0, form), form, origin), [form, origin]);
  const props = useAnimatedProps(() => ({ d: pollenPath(burst.get(), c.x, c.y, origin.s), opacity: pollenOpacity(burst.get()) }));
  return <APath fill={color} animatedProps={props} />;
}
