// The NatureCare emblem, animated from the actual logo: the gold ring draws itself, the eight green petals of the
// flower bloom into place one after another, the cream seed lines trace their circles and the leaf sprouts from its
// stem. With `image` (the app logo: the gold bag or the delivery bike) the emblem then hands over to that logo.
// `mode="wait"` keeps a calm loop for long waits: the flower turns slowly and the ring breathes. Static with reduced
// motion. One component for start-up, sign-in, splash hand-off and general waiting in both apps.
// `variant` (save | fetch | done) reuses the same emblem geometry for short, purposeful states: "save" pulses the
// petals in turn while the flower turns, "fetch" redraws only the gold ring, "done" gathers the petals into a drawn
// green check. A variant ignores `mode` and `image`.
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Image, View, type ImageSourcePropType } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { duration, ease, native } from "./motion";
import { StateGlyph } from "./StateGlyph";
import { useReduceMotion, useUITheme } from "./theme";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const PETALS = 8;
// 100×100 drawing grid. A petal points up from the centre; the others are rotations of it.
const PETAL = "M50 50 C63 38 63 24 50 16 C37 24 37 38 50 50 Z";
const SEED_R = 17;
const RING_R = 44;
const RING_C = 2 * Math.PI * RING_R;
const SEED_C = 2 * Math.PI * SEED_R;

export type AnimatedLogoVariant = "save" | "fetch" | "done";
/** Pace of the variants (ms). Kept here so the captain's `shippingMotion` and the kit cannot drift apart. */
export const logoVariantMotion = { petalStep: 90, petalPulse: 360, turn: 1800, ringDraw: 900, ringFade: 200, gather: 220, done: 480 } as const;

export type AnimatedLogoProps = {
  size?: number;
  /** "intro": plays once and settles. "wait": plays, then loops gently while something is pending. */
  mode?: "intro" | "wait";
  /** The app logo to hand over to after the emblem assembles (marketer bag, captain bike). */
  image?: ImageSourcePropType;
  /** Stop all motion (for example when the screen is hidden). */
  active?: boolean;
  label?: string;
  testID?: string;
  onSettled?: () => void;
  /** Short purposeful state drawn from the same emblem: save (loop), fetch (loop), done (plays once). */
  variant?: AnimatedLogoVariant;
  /** `done` only: called when the check has finished drawing (immediately with reduced motion). */
  onDone?: () => void;
};

export function AnimatedLogo({ size = 120, mode = "intro", image, active = true, label = "شعار NatureCare", testID, onSettled, variant, onDone: onDoneProp }: AnimatedLogoProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const still = reduced || !active;
  const m = logoVariantMotion;
  const pulse = useMemo(() => Array.from({ length: PETALS }, () => new Animated.Value(0)), []);
  const gather = useRef(new Animated.Value(still && variant === "done" ? 1 : 0)).current;
  const checkIn = useRef(new Animated.Value(still && variant === "done" ? 1 : 0)).current;
  const ringFade = useRef(new Animated.Value(1)).current;
  const doneCb = useRef(onDoneProp);
  doneCb.current = onDoneProp;
  const ring = useRef(new Animated.Value(still ? 1 : 0)).current;
  const seeds = useRef(new Animated.Value(still ? 1 : 0)).current;
  const leaf = useRef(new Animated.Value(still ? 1 : 0)).current;
  const handover = useRef(new Animated.Value(still && image ? 1 : 0)).current;
  const turn = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const petals = useMemo(() => Array.from({ length: PETALS }, () => new Animated.Value(still ? 1 : 0)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const settled = useRef(onSettled);
  settled.current = onSettled;
  if (variant) image = undefined;

  useEffect(() => {
    let alive = true;
    let loop: Animated.CompositeAnimation | undefined;
    const all = [ring, seeds, leaf, handover, turn, breathe, gather, checkIn, ringFade, ...pulse, ...petals];
    all.forEach(v => v.stopAnimation());
    if (variant) {
      // The emblem is already assembled: variants only add the one motion that tells the state.
      [ring, seeds, leaf, ringFade, ...petals].forEach(v => v.setValue(1));
      handover.setValue(0); turn.setValue(0); breathe.setValue(0); gather.setValue(0); checkIn.setValue(0);
      pulse.forEach(v => v.setValue(0));
      if (variant === "done") {
        if (still) { gather.setValue(1); checkIn.setValue(1); doneCb.current?.(); return; }
        const run = Animated.parallel([
          Animated.timing(gather, { toValue: 1, duration: m.gather, easing: ease.out, useNativeDriver: native }),
          Animated.sequence([Animated.delay(60), Animated.timing(checkIn, { toValue: 1, duration: 160, easing: ease.out, useNativeDriver: native })]),
          Animated.delay(m.done),
        ]);
        run.start(({ finished }) => { if (finished && alive) doneCb.current?.(); });
        return () => { alive = false; run.stop(); all.forEach(v => v.stopAnimation()); };
      }
      if (still) return;
      if (variant === "save") {
        const cycle = m.turn;
        const pulses = Animated.stagger(m.petalStep, pulse.map(v => Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: m.petalPulse / 2, easing: ease.out, useNativeDriver: native }),
          Animated.timing(v, { toValue: 0, duration: m.petalPulse / 2, easing: ease.inOut, useNativeDriver: native }),
        ])));
        loop = Animated.parallel([
          Animated.loop(Animated.timing(turn, { toValue: 1, duration: cycle, easing: Easing.linear, useNativeDriver: native })),
          Animated.loop(Animated.sequence([pulses, Animated.delay(Math.max(0, cycle - ((PETALS - 1) * m.petalStep + m.petalPulse)))])),
        ]);
      } else {
        ring.setValue(0);
        loop = Animated.loop(Animated.sequence([
          Animated.timing(ring, { toValue: 1, duration: m.ringDraw, easing: ease.inOut, useNativeDriver: false }),
          Animated.timing(ringFade, { toValue: 0, duration: m.ringFade, easing: ease.out, useNativeDriver: false }),
          Animated.timing(ring, { toValue: 0, duration: 0, useNativeDriver: false }),
          Animated.timing(ringFade, { toValue: 1, duration: 0, useNativeDriver: false }),
        ]));
      }
      loop.start();
      return () => { alive = false; loop?.stop(); all.forEach(v => v.stopAnimation()); };
    }
    if (still) {
      [ring, seeds, leaf, ...petals].forEach(v => v.setValue(1));
      handover.setValue(image ? 1 : 0); turn.setValue(0); breathe.setValue(0);
      settled.current?.();
      return;
    }
    [ring, seeds, leaf, handover, ...petals].forEach(v => v.setValue(0));
    const bloom = Animated.stagger(duration.stagger + 25, petals.map(v =>
      Animated.timing(v, { toValue: 1, duration: 420, easing: ease.pop, useNativeDriver: native })));
    const intro = Animated.sequence([
      Animated.parallel([
        Animated.timing(ring, { toValue: 1, duration: 700, easing: ease.inOut, useNativeDriver: false }),
        Animated.sequence([Animated.delay(180), bloom]),
        Animated.sequence([Animated.delay(520), Animated.timing(seeds, { toValue: 1, duration: 620, easing: ease.out, useNativeDriver: false })]),
        Animated.sequence([Animated.delay(820), Animated.timing(leaf, { toValue: 1, duration: 420, easing: ease.pop, useNativeDriver: native })]),
      ]),
      ...(image ? [Animated.timing(handover, { toValue: 1, duration: 360, easing: ease.out, useNativeDriver: native })] : []),
    ]);
    intro.start(({ finished }) => {
      if (!finished || !alive) return;
      settled.current?.();
      if (mode !== "wait") return;
      loop = Animated.parallel([
        Animated.loop(Animated.timing(turn, { toValue: 1, duration: 9000, easing: ease.inOut, useNativeDriver: native })),
        Animated.loop(Animated.sequence([
          Animated.timing(breathe, { toValue: 1, duration: duration.breathe, easing: ease.breathe, useNativeDriver: native }),
          Animated.timing(breathe, { toValue: 0, duration: duration.breathe, easing: ease.breathe, useNativeDriver: native }),
        ])),
      ]);
      loop.start();
    });
    return () => { alive = false; intro.stop(); loop?.stop(); all.forEach(v => v.stopAnimation()); };
  }, [still, mode, image, variant, m, ring, seeds, leaf, handover, turn, breathe, gather, checkIn, ringFade, pulse, petals]);

  const emblemOpacity = variant === "done" ? gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })
    : image ? handover.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1;
  const emblemScale = image ? handover.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }) : 1;
  const spin = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const breath = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });
  const fill = { position: "absolute" as const, top: 0, left: 0, width: size, height: size };

  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size }}>
      <Animated.View style={[fill, { opacity: emblemOpacity, transform: [{ scale: emblemScale }, { scale: breath }] }]}>
        <Svg width={size} height={size} viewBox="0 0 100 100" style={fill}>
          <Circle cx={50} cy={50} r={RING_R} fill={theme.goldSoft} opacity={0.35} />
          <AnimatedCircle cx={50} cy={50} r={RING_R} fill="none" stroke={theme.gold} strokeWidth={3} strokeLinecap="round" opacity={ringFade}
            strokeDasharray={`${RING_C} ${RING_C}`} transform="rotate(-90 50 50)"
            strokeDashoffset={ring.interpolate({ inputRange: [0, 1], outputRange: [RING_C, 0] })} />
        </Svg>
        <Animated.View style={[fill, { transform: [{ rotate: spin }] }]}>
          {petals.map((v, i) => (
            <Animated.View key={i} style={[fill, { opacity: v, transform: [
              { rotate: `${i * (360 / PETALS)}deg` },
              { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) },
              { scale: pulse[i].interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
              { scale: gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) },
            ] }]}>
              <Svg width={size} height={size} viewBox="0 0 100 100">
                <Defs>
                  <LinearGradient id={`petal${i}`} x1="0" y1="1" x2="0" y2="0">
                    <Stop offset="0" stopColor="#3f8f1c" />
                    <Stop offset="1" stopColor="#7cc234" />
                  </LinearGradient>
                </Defs>
                <Path d={PETAL} fill={`url(#petal${i})`} />
              </Svg>
            </Animated.View>
          ))}
          <Svg width={size} height={size} viewBox="0 0 100 100" style={fill}>
            {Array.from({ length: PETALS }, (_, i) => {
              const a = (i * 2 * Math.PI) / PETALS;
              return <AnimatedCircle key={i} cx={50 + SEED_R * Math.sin(a)} cy={50 - SEED_R * Math.cos(a)} r={SEED_R} fill="none"
                stroke="#f7ecd3" strokeWidth={1.1} strokeDasharray={`${SEED_C} ${SEED_C}`}
                strokeDashoffset={seeds.interpolate({ inputRange: [0, 1], outputRange: [SEED_C, 0] })} />;
            })}
          </Svg>
        </Animated.View>
        {/* The leaf grows from its stem at the centre of this square, so scaling about the centre reads as sprouting. */}
        <Animated.View style={{ position: "absolute", width: size * 0.36, height: size * 0.36, top: size * 0.02, left: size * 0.52,
          opacity: leaf, transform: [{ scale: leaf }, { rotate: leaf.interpolate({ inputRange: [0, 1], outputRange: ["-24deg", "0deg"] }) }] }}>
          <Svg width="100%" height="100%" viewBox="0 0 36 36">
            <Defs>
              <LinearGradient id="leaf" x1="0" y1="1" x2="1" y2="0">
                <Stop offset="0" stopColor="#5aa51e" />
                <Stop offset="1" stopColor="#a6dc4a" />
              </LinearGradient>
            </Defs>
            <Path d="M18 18 C20 9 27 4 35 3 C34 11 28 17 18 18 Z" fill="url(#leaf)" />
            <Path d="M18 18 C23 12 28 8 33 5" stroke="#e6f5c8" strokeWidth={0.9} fill="none" strokeLinecap="round" />
          </Svg>
        </Animated.View>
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
    </View>
  );
}
