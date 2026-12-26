// The NatureCare logo, animated from the company's own mark (flower.ts: the traced flower, 24 pieces, no circle; owner,
// 3 December 2026): the heart gathers, the inner leaves open round it and the outer leaves unfold with a small turn,
// all on the native driver. With `image` (the app logo: the gold bag or the delivery bike) the flower then hands over to
// that logo. `mode="wait"` keeps a calm loop for long waits: the whole mark breathes, and the flower turns slowly when it
// is not handed over to an image. Static with reduced motion. One component for start-up, sign-in, splash hand-off and
// general waiting in every app (docs/motion-map.ar.md §2). `once` plays the assembly once per place per session;
// `intro={false}` starts with the settled mark (the app's logo in place), for the screen right after a splash.
// `variant` (save | fetch | done) reuses the same flower for short, purposeful states: "save" pulses its three rings in
// turn while the flower turns, "fetch" dims and restores the outer leaves, "done" gathers the flower into a drawn green
// check. A variant ignores `mode` and `image`.
// An app whose theme brings its own artwork (`theme.logo`) opens that artwork the same way: its three rings are pictures
// that lie over each other exactly, so the flower ends as the very picture the header shows. The assembly waits for the
// three to arrive, never longer than RINGS_WAIT: after that the whole mark simply stands there.
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image, type ImageSourcePropType } from "react-native";
import Svg, { Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { FLOWER_PIECE_CENTRES, FLOWER_PIECES, FLOWER_RELIEF, FLOWER_VIEWBOX, flowerDetail } from "./flower";
import { duration, ease, native } from "./motion";
import { landRun } from "./readableFade";
import { StateGlyph } from "./StateGlyph";
import { useReduceMotion, useUITheme } from "./theme";

/** The flower's three rings, by each piece's distance from the centre: the heart, the inner leaves, the outer leaves. */
const RINGS: readonly (readonly number[])[] = (() => {
  const ring = (i: number) => { const [x, y] = FLOWER_PIECE_CENTRES[i]; const r = Math.hypot(x - 500, y - 500); return r < 170 ? 0 : r < 310 ? 1 : 2; };
  return [0, 1, 2].map((g) => FLOWER_PIECES.map((_, i) => i).filter((i) => ring(i) === g));
})();
/** Each ring's starting scale: the heart gathers from further, the outer leaves only settle. */
const FROM = [0.5, 0.7, 0.85] as const;

export type AnimatedLogoVariant = "save" | "fetch" | "done";
/** Pace of the variants (ms). Kept here so the captain's `shippingMotion` and the kit cannot drift apart. */
export const logoVariantMotion = { petalStep: 90, petalPulse: 360, turn: 1800, ringDraw: 900, ringFade: 200, gather: 220, done: 480 } as const;
/** The assembly (ms from the start): heart, inner leaves, outer leaves; the outer leaves turn into place over all of it.
 *  The turn is the wait loop's one revolution. */
export const logoIntro = { heartAfter: 0, heart: 420, innerAfter: 240, inner: 480, outerAfter: 520, outer: 720, turn: 9000 } as const;
const INTRO_END = Math.max(logoIntro.heartAfter + logoIntro.heart, logoIntro.innerAfter + logoIntro.inner, logoIntro.outerAfter + logoIntro.outer);
/** The hand-over to the app's logo fits the whole brand moment in duration.brand (1240 + 160 = 1400 ms). */
export const LOGO_HANDOVER = duration.brand - INTRO_END;
/** How long the assembly waits for an artwork's three rings (ms). */
export const RINGS_WAIT = 700;
/** The places (`once` keys) whose assembly already played in this session: the JavaScript module's lifetime. */
const played = new Set<string>();

export type AnimatedLogoProps = {
  size?: number;
  /** "intro": plays once and settles. "wait": plays, then loops gently while something is pending. */
  mode?: "intro" | "wait";
  /** The app logo to hand over to after the flower assembles (marketer bag, captain bike). */
  image?: ImageSourcePropType;
  /** Stop all motion (for example when the screen is hidden). */
  active?: boolean;
  label?: string;
  testID?: string;
  onSettled?: () => void;
  /** Short purposeful state drawn from the same flower: save (loop), fetch (loop), done (plays once). */
  variant?: AnimatedLogoVariant;
  /** `done` only: called when the check has finished drawing (immediately with reduced motion). */
  onDone?: () => void;
  /** Assemble when it first shows (default). Off: the settled mark is drawn at once (the app's logo in place when `image`
   *  is given) and "wait" goes straight to its breathing: a native or web splash showed this logo just before. */
  intro?: boolean;
  /** Assemble once per session for this place: a later mount with the same key is drawn settled (and, in "wait",
   *  breathes). */
  once?: string;
};

export function AnimatedLogo({ size = 120, mode = "intro", image, active = true, label = "شعار NatureCare", testID, onSettled, variant, onDone: onDoneProp, intro = true, once }: AnimatedLogoProps) {
  const reduced = useReduceMotion();
  const still = reduced || !active;
  // Each copy's own gradient ids: two logos on one web page must not share url(#dome0).
  const ids = useId().replace(/[^a-zA-Z0-9]/g, "");
  // Decided once per mount: the assembly plays unless it is turned off or this place already played it this session.
  const [assemble] = useState(() => intro && !(once && played.has(once)));
  useEffect(() => { if (once) played.add(once); }, [once]);
  // Set when this instance starts its assembly: a later run of the effect (active false -> true, a reduced-motion toggle,
  // a mode or image change) draws the settled mark, or breathes in "wait", and never assembles again.
  const assembled = useRef(false);
  const atRest = still || !assemble;
  const art = useUITheme().logo;
  const ringArt = art && (size <= 48 && art.small ? art.small : art.rings);
  // The heart's picture lies over the others, as in the artwork; the traced pieces never meet, so their order is free.
  // The rings are drawn where they move on their own: an assembly, or a variant. Everything else is the one picture.
  const [rings, setRings] = useState<"waiting" | "here" | "late">(art && !variant && !atRest ? "waiting" : "here");
  const landed = useRef(0);
  useEffect(() => {
    if (rings !== "waiting") return;
    const timer = setTimeout(() => setRings("late"), RINGS_WAIT);
    return () => clearTimeout(timer);
  }, [rings]);
  const ringLanded = () => { landed.current += 1; if (landed.current === RINGS.length) setRings((now) => (now === "waiting" ? "here" : now)); };
  const whole = !!art && !variant && (rings === "late" || (atRest && !assembled.current));
  const m = logoVariantMotion;
  const grow = useMemo(() => RINGS.map(() => new Animated.Value(atRest ? 1 : 0)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const pulse = useMemo(() => RINGS.map(() => new Animated.Value(0)), []);
  const unfold = useRef(new Animated.Value(atRest ? 1 : 0)).current;
  const dim = useRef(new Animated.Value(0)).current;
  const gather = useRef(new Animated.Value(still && variant === "done" ? 1 : 0)).current;
  const checkIn = useRef(new Animated.Value(still && variant === "done" ? 1 : 0)).current;
  const handover = useRef(new Animated.Value(atRest && image ? 1 : 0)).current;
  const turn = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const doneCb = useRef(onDoneProp);
  doneCb.current = onDoneProp;
  const settled = useRef(onSettled);
  settled.current = onSettled;
  if (variant) image = undefined;

  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    const all = [unfold, dim, gather, checkIn, handover, turn, breathe, ...grow, ...pulse];
    all.forEach(v => v.stopAnimation());
    const timing = (v: Animated.Value, toValue: number, ms: number, easing: (t: number) => number, delay = 0) =>
      Animated.timing(v, { toValue, duration: ms, delay, easing, useNativeDriver: native });
    // The calm wait: the whole mark breathes (on the root, so it shows with an image too); the flower also turns, at an
    // even pace, when it is not handed over to an image.
    const waitLoop = () => Animated.parallel([
      ...(image ? [] : [Animated.loop(timing(turn, 1, logoIntro.turn, Easing.linear))]),
      Animated.loop(Animated.sequence([timing(breathe, 1, duration.breathe, ease.breathe), timing(breathe, 0, duration.breathe, ease.breathe)])),
    ]);
    if (variant) {
      // The flower is already assembled: variants only add the one motion that tells the state.
      [unfold, ...grow].forEach(v => v.setValue(1));
      handover.setValue(0); turn.setValue(0); breathe.setValue(0); dim.setValue(0); gather.setValue(0); checkIn.setValue(0);
      pulse.forEach(v => v.setValue(0));
      if (variant === "done") {
        if (still) { gather.setValue(1); checkIn.setValue(1); doneCb.current?.(); return; }
        const run = Animated.parallel([
          timing(gather, 1, m.gather, ease.out),
          timing(checkIn, 1, 160, ease.out, 60),
          Animated.delay(m.done),
        ]);
        const leave = landRun(run, () => { gather.setValue(1); checkIn.setValue(1); doneCb.current?.(); }, m.done);
        return () => { leave(); all.forEach(v => v.stopAnimation()); };
      }
      if (still) return;
      if (variant === "save") {
        const cycle = m.turn;
        const pulses = Animated.stagger(m.petalStep, pulse.map(v => Animated.sequence([
          timing(v, 1, m.petalPulse / 2, ease.out), timing(v, 0, m.petalPulse / 2, ease.inOut),
        ])));
        loop = Animated.parallel([
          Animated.loop(timing(turn, 1, cycle, Easing.linear)),
          Animated.loop(Animated.sequence([pulses, Animated.delay(Math.max(0, cycle - ((RINGS.length - 1) * m.petalStep + m.petalPulse)))])),
        ]);
      } else {
        loop = Animated.loop(Animated.sequence([timing(dim, 1, m.ringDraw / 2, ease.inOut), timing(dim, 0, m.ringDraw / 2, ease.inOut)]));
      }
      loop.start();
      return () => { loop?.stop(); all.forEach(v => v.stopAnimation()); };
    }
    if (rings === "waiting" && !still) return;
    if (rings === "late") assembled.current = true;
    if (still || !assemble || assembled.current) {
      [unfold, ...grow].forEach(v => v.setValue(1));
      handover.setValue(image ? 1 : 0); turn.setValue(0); breathe.setValue(0);
      settled.current?.();
      if (still || mode !== "wait") return;
      loop = waitLoop();
      loop.start();
      return () => { loop?.stop(); all.forEach(v => v.stopAnimation()); };
    }
    assembled.current = true;
    [unfold, handover, ...grow].forEach(v => v.setValue(0));
    const intro = Animated.sequence([
      Animated.parallel([
        timing(grow[0], 1, logoIntro.heart, ease.out, logoIntro.heartAfter),
        timing(grow[1], 1, logoIntro.inner, ease.out, logoIntro.innerAfter),
        timing(grow[2], 1, logoIntro.outer, ease.pop, logoIntro.outerAfter),
        timing(unfold, 1, INTRO_END, ease.out),
      ]),
      ...(image ? [timing(handover, 1, LOGO_HANDOVER, ease.out)] : []),
    ]);
    const leave = landRun(intro, () => {
      [unfold, ...grow].forEach(v => v.setValue(1));
      if (image) handover.setValue(1);
      settled.current?.();
      if (mode !== "wait") return;
      loop = waitLoop();
      loop.start();
    }, INTRO_END + (image ? LOGO_HANDOVER : 0));
    return () => { leave(); loop?.stop(); all.forEach(v => v.stopAnimation()); };
  }, [still, assemble, rings, mode, image, variant, m, unfold, dim, gather, checkIn, handover, turn, breathe, grow, pulse]);

  const flowerOpacity = variant === "done" ? gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })
    : image ? handover.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1;
  const flowerScale = image ? handover.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }) : 1;
  const spin = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const breath = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });
  const fill = { position: "absolute" as const, top: 0, left: 0, width: size, height: size };
  const { inset } = flowerDetail(size);
  // Each piece drawn in a little towards its own centre at small sizes, so the open lines stay about a dp wide.
  const at = (i: number) => {
    if (inset === 1) return undefined;
    const [cx, cy] = FLOWER_PIECE_CENTRES[i];
    return `translate(${cx} ${cy}) scale(${inset}) translate(${-cx} ${-cy})`;
  };

  return (
    <Animated.View testID={testID} accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label || undefined}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"} accessibilityElementsHidden={!label}
      style={{ width: size, height: size, transform: [{ scale: breath }] }}>
      <Animated.View style={[fill, { opacity: flowerOpacity, transform: [{ scale: flowerScale }, { rotate: spin }] }]}>
        {whole ? <Image source={art.mark} accessible={false} alt="" fadeDuration={0} style={fill} /> : (art ? [2, 1, 0] : [0, 1, 2]).map((g) => (
          <Animated.View key={g} style={[fill, {
            opacity: g === 2 ? Animated.multiply(grow[g], dim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] })) : grow[g],
            transform: [
              ...(g === 2 ? [{ rotate: unfold.interpolate({ inputRange: [0, 1], outputRange: ["-24deg", "0deg"] }) }] : []),
              { scale: grow[g].interpolate({ inputRange: [0, 1], outputRange: [FROM[g], 1] }) },
              { scale: pulse[g].interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
              { scale: gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) },
            ] }]}>
            {ringArt ? <Image source={ringArt[g]} accessible={false} alt="" fadeDuration={0} onLoad={ringLanded} onError={() => setRings("late")} style={fill} /> : <Svg width={size} height={size} viewBox={FLOWER_VIEWBOX}>
              <Defs>
                {/* Each piece's dome, fitted to the piece itself (Flower.tsx): lit at its crest, deepening to its edge. */}
                <RadialGradient id={`${ids}dome${g}`} cx="0.5" cy="0.5" r="0.62">
                  <Stop offset="0" stopColor={FLOWER_RELIEF.crest} />
                  <Stop offset="0.5" stopColor={FLOWER_RELIEF.body} />
                  <Stop offset="1" stopColor={FLOWER_RELIEF.edge} />
                </RadialGradient>
              </Defs>
              {RINGS[g].map((i) => <Path key={i} d={FLOWER_PIECES[i]} transform={at(i)} fill={`url(#${ids}dome${g})`} />)}
            </Svg>}
          </Animated.View>
        ))}
      </Animated.View>
      {variant === "done" ? (
        <Animated.View pointerEvents="none" style={[fill, { alignItems: "center", justifyContent: "center", opacity: checkIn,
          transform: [{ scale: checkIn.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }]}>
          <StateGlyph meaning="done" size={size * 0.9} play={!still} />
        </Animated.View>
      ) : null}
      {image ? (
        <Animated.View style={[fill, { opacity: handover, transform: [{ scale: handover.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}>
          <Image source={image} accessible={false} style={{ width: size, height: size, borderRadius: size * 0.24 }} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
