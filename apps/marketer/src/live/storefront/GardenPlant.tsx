// One plant of the achievement garden, drawn from gardenArt.ts. Its whole shape follows one shared value, `life`,
// so growing, blooming, a drop of water and a gentle sway all run on the UI thread through useAnimatedProps with no
// React render per frame. A plant only moves when its `script` (from ClubGarden) changes: once on arrival and once
// per real change in points.
import React, { memo, useEffect, useMemo } from "react";
import Svg, { Circle, Ellipse, G, Path } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import {
  bloomAmount,
  budOpacity,
  budPath,
  centerRadius,
  flowerCenter,
  leavesPath,
  petalsOpacity,
  petalsPath,
  seedOpacity,
  stem,
  stemPath,
  stemWidth,
  type Origin,
  type PlantForm,
} from "./gardenArt";
import { BLOOM_AT, NEAR_AT, type PlantScript } from "./garden";

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

// Strong ease-out for growth and entrances; ease-in-out for a plant changing on screen; gravity for the drop.
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
const FALL = Easing.bezier(0.55, 0, 0.9, 0.5);
const timed = (to: number, duration: number, easing = EASE_OUT) =>
  withTiming(to, { duration, easing, reduceMotion: ReduceMotion.System });

export type PlantColors = {
  stem: string; leafFront: string; leafBack: string; vein: string; bud: string; budInner: string;
  petalBack: string; petalFront: string; petalEdge: string; center: string; ghost: string; glow: string;
  water: string; pollen: string; seed: string; mound: string;
};

const POLLEN = 12;
const pollen = Array.from({ length: POLLEN }, (_, i) => ({
  angle: -Math.PI / 2 + (i / (POLLEN - 1) - 0.5) * 2.9 + ((i * 37) % 7) * 0.03,
  reach: 22 + ((i * 7) % 11) * 1.8,
  size: 1.6 + (i % 3) * 0.55,
}));

export const GardenPlant = memo(function GardenPlant({ form, origin, width, height, colors, script, token, reduced, silhouette, faded }: {
  form: PlantForm;
  origin: Origin;
  width: number;
  height: number;
  colors: PlantColors;
  script: PlantScript;
  /** Changing the token replays the script. */
  token: number;
  reduced: boolean;
  /** Draw the bloomed plant's outline behind it: what this plant becomes. */
  silhouette: boolean;
  /** A tier further ahead: only its outline, quieter. */
  faded?: boolean;
}) {
  const life = useSharedValue(script.from);
  const lean = useSharedValue(0);
  const drop = useSharedValue(0);
  const burst = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(life); cancelAnimation(lean); cancelAnimation(drop); cancelAnimation(burst);
    const last = script.steps.length ? script.steps[script.steps.length - 1].to : script.from;
    lean.set(0); drop.set(0); burst.set(0);
    if (reduced) { life.set(last); return; }
    life.set(script.from);
    if (script.steps.length) {
      let clock = 0;
      const parts = script.steps.map((step) => {
        const wait = Math.max(0, step.at - clock);
        clock = step.at + step.ms;
        return withDelay(wait, timed(step.to, step.ms, step.curve === "inOut" ? EASE_IN_OUT : EASE_OUT));
      });
      life.set(parts.length === 1 ? parts[0] : withSequence(...parts));
    }
    if (script.drop != null) {
      drop.set(withDelay(script.drop, withSequence(
        withTiming(1, { duration: 380, easing: FALL, reduceMotion: ReduceMotion.System }),
        timed(2, 320),
      )));
    }
    if (script.sway) {
      const s = script.sway;
      lean.set(withDelay(s.at, s.kind === "gain"
        ? withSequence(timed(4.5, 170), timed(-2.2, 260, EASE_IN_OUT), timed(0, 320, EASE_IN_OUT))
        : withSequence(timed(-4, 320, EASE_IN_OUT), timed(0, 520, EASE_IN_OUT))));
    }
    if (script.burst != null) burst.set(withDelay(script.burst, withTiming(1, { duration: 1000, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System })));
    return () => { cancelAnimation(life); cancelAnimation(lean); cancelAnimation(drop); cancelAnimation(burst); };
    // The script is replayed only when its token changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, reduced]);

  // The plant it will become, as a quiet outline. Static, computed once.
  const outline = useMemo(() => silhouette || faded ? {
    stem: stemPath(1, 0, form, origin),
    leaves: leavesPath(1, 0, form, origin, 1) + leavesPath(1, 0, form, origin, -1),
    petals: petalsPath(1, 0, form, origin, 0),
  } : null, [silhouette, faded, form, origin]);

  const stemProps = useAnimatedProps(() => ({ d: stemPath(life.get(), lean.get(), form, origin), strokeWidth: stemWidth(life.get()) * origin.s, opacity: life.get() > 0.004 ? 1 : 0 }));
  const backLeaves = useAnimatedProps(() => ({ d: leavesPath(life.get(), lean.get(), form, origin, -1) }));
  const frontLeaves = useAnimatedProps(() => ({ d: leavesPath(life.get(), lean.get(), form, origin, 1) }));
  const veins = useAnimatedProps(() => ({ d: leavesPath(life.get(), lean.get(), form, origin, 1, true) + leavesPath(life.get(), lean.get(), form, origin, -1, true) }));
  const bud = useAnimatedProps(() => ({ d: budPath(life.get(), lean.get(), form, origin), opacity: budOpacity(life.get()) }));
  const budInner = useAnimatedProps(() => ({ d: budPath(life.get(), lean.get(), form, origin, true), opacity: budOpacity(life.get()) * Math.min(1, Math.max(0, (life.get() - 0.58) / 0.2)) }));
  const petalsBack = useAnimatedProps(() => ({ d: petalsPath(life.get(), lean.get(), form, origin, 0), opacity: petalsOpacity(life.get()) }));
  const petalsFront = useAnimatedProps(() => ({ d: petalsPath(life.get(), lean.get(), form, origin, 1), opacity: petalsOpacity(life.get()) }));
  const center = useAnimatedProps(() => {
    const c = flowerCenter(life.get(), lean.get(), form, origin);
    return { cx: c.x, cy: c.y, r: centerRadius(life.get(), form, origin) };
  });
  // Near the next tier the bud wears a soft gold ring; it settles with the bud and never pulses.
  const glow = useAnimatedProps(() => {
    const c = flowerCenter(life.get(), lean.get(), form, origin);
    const near = Math.min(1, Math.max(0, (life.get() - NEAR_AT * BLOOM_AT) / 0.03)) * (1 - bloomAmount(life.get()));
    return { cx: c.x, cy: c.y, r: c.r * 1.9 + 2.5 * origin.s, opacity: near };
  });
  const seed = useAnimatedProps(() => ({ opacity: seedOpacity(life.get()) }));

  return (
    <Svg width={width} height={height} accessible={false} aria-hidden>
      <Ellipse cx={origin.x} cy={origin.y + 2 * origin.s} rx={15 * origin.s} ry={3.2 * origin.s} fill={colors.mound} />
      {outline && (
        // What this plant becomes, as a soft solid silhouette (like a plant seen through morning mist): quieter
        // behind the growing plant, a little firmer for a tier further ahead.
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
        {script.drop != null && !reduced && <Drop drop={drop} life={life} form={form} origin={origin} color={colors.water} />}
        {script.burst != null && !reduced && pollen.map((p, i) => <Pollen key={i} {...p} burst={burst} form={form} origin={origin} color={i % 3 ? colors.pollen : colors.glow} />)}
      </>}
    </Svg>
  );
});

/** A water drop that falls onto the top of the plant, then a ring spreads where it landed. */
function Drop({ drop, life, form, origin, color }: { drop: SharedValue<number>; life: SharedValue<number>; form: PlantForm; origin: Origin; color: string }) {
  const body = useAnimatedProps(() => {
    const t = drop.get();
    const s = stem(life.get(), 0, form);
    const x = origin.x + s.tx * origin.s, land = origin.y - (s.H + 4) * origin.s;
    const y = -6 + (land + 6) * Math.min(1, t);
    const r = 3.2 * origin.s;
    return {
      d: `M${x} ${y - r * 2.2} C${x + r * 0.4} ${y - r * 1.2} ${x + r} ${y - r * 0.5} ${x + r} ${y} A${r} ${r} 0 1 1 ${x - r} ${y} C${x - r} ${y - r * 0.5} ${x - r * 0.4} ${y - r * 1.2} ${x} ${y - r * 2.2}Z`,
      opacity: t <= 0 || t >= 1 ? 0 : 0.9,
    };
  });
  const ring = useAnimatedProps(() => {
    const t = Math.max(0, drop.get() - 1);
    const s = stem(life.get(), 0, form);
    return { cx: origin.x + s.tx * origin.s, cy: origin.y - (s.H + 2) * origin.s, r: (3 + 11 * t) * origin.s, opacity: t > 0 && t < 1 ? (1 - t) * 0.7 : 0 };
  });
  return <>
    <APath fill={color} animatedProps={body} />
    <ACircle fill="none" stroke={color} strokeWidth={1.2 * origin.s} animatedProps={ring} />
  </>;
}

/** A soft gold light that opens behind the new flower and fades. */
function BloomLight({ burst, form, origin, color }: { burst: SharedValue<number>; form: PlantForm; origin: Origin; color: string }) {
  const c = useMemo(() => flowerCenter(1, 0, form, origin), [form, origin]);
  const props = useAnimatedProps(() => {
    const t = burst.get();
    return { r: (8 + 26 * (1 - (1 - t) * (1 - t))) * origin.s, opacity: t <= 0 || t >= 1 ? 0 : 0.3 * (1 - t) * (1 - t) };
  });
  return <ACircle cx={c.x} cy={c.y} fill={color} animatedProps={props} />;
}

/** One grain of gold pollen from the newly opened flower. */
function Pollen({ angle, reach, size, burst, form, origin, color }: { angle: number; reach: number; size: number; burst: SharedValue<number>; form: PlantForm; origin: Origin; color: string }) {
  const c = useMemo(() => flowerCenter(1, 0, form, origin), [form, origin]);
  const props = useAnimatedProps(() => {
    const t = burst.get();
    const e = 1 - (1 - t) * (1 - t);
    const d = reach * e * origin.s;
    return {
      cx: c.x + Math.cos(angle) * d,
      cy: c.y + Math.sin(angle) * d + 9 * t * t * origin.s,
      r: size * origin.s * (1 - 0.4 * t),
      // Grains appear once they have left the flower's heart, so the burst never starts as a clump on the petals.
      opacity: t <= 0.08 || t >= 1 ? 0 : t < 0.2 ? (t - 0.08) / 0.12 : 1 - (t - 0.2) / 0.8,
    };
  });
  return <ACircle fill={color} animatedProps={props} />;
}
