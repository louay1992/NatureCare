// A fuel-pump counter: each digit is a wheel; when the value drops the lower wheels spin more, then settle.
// The custody button floats in a corner of the pickups screen and shows «−100,000» rising from it after a delivery.
// On «إيداعات المحفظة» the opposite happens: cash enters his custody, so a green «+200,000» settles above the counter
// while it rolls up to the server's new figure.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View } from "react-native";
import { duration, ease, landRun } from "@naturecare/ui";
import { Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { money } from "../domain/model";

const native = Platform.OS !== "web";
const H = 26;

function Wheel({ digit, turns, delay, ink }: { digit: number; turns: number; delay: number; ink: string }) {
  const motion = useMotion();
  const pos = useAnimatedValue(-(20 + digit) * H);
  const last = useRef(digit);
  useEffect(() => {
    const from = last.current;
    last.current = digit;
    if (from === digit && turns === 0) return;
    if (!motion) { pos.setValue(-(20 + digit) * H); return; }
    // Down-counting: start a few rows up and roll to the new digit in the middle strip.
    pos.setValue(-(20 + from) * H);
    // On its digit even if the phone never reports the end: a wheel left short would show another amount.
    landRun(Animated.timing(pos, { toValue: -(20 + digit) * H - turns * 10 * H, duration: 900 + turns * 250, delay, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
      () => pos.setValue(-(20 + digit) * H), delay + 900 + turns * 250);
  }, [digit, turns, delay, motion, pos]);
  return (
    <View style={{ height: H, width: 15, overflow: "hidden" }}>
      <Animated.View style={{ transform: [{ translateY: pos }] }}>
        {Array.from({ length: 50 }, (_, i) => (
          <Text key={i} style={{ height: H, lineHeight: H, fontSize: 19, fontWeight: "700", color: ink, textAlign: "center", fontVariant: ["tabular-nums"] }}>
            {(i % 10 + 10) % 10}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

export function Odometer({ value, ink }: { value: number; ink: string }) {
  const [spin, setSpin] = useState({ value, turns: [] as number[] });
  if (spin.value !== value) {
    // How far each wheel travels: the units most, the thousands a little, like a pump.
    const a = String(Math.round(Math.abs(spin.value))), b = String(Math.round(Math.abs(value)));
    const len = Math.max(a.length, b.length);
    setSpin({ value, turns: Array.from({ length: len }, (_, i) => (a !== b ? Math.max(0, 2 - Math.floor((len - 1 - i) / 2)) : 0)) });
  }
  const digits = String(Math.round(Math.abs(value)));
  const groups: React.ReactNode[] = [];
  for (let i = 0; i < digits.length; i++) {
    const fromRight = digits.length - i;
    groups.push(<Wheel key={i + "-" + digits.length} digit={Number(digits[i])} turns={spin.turns[i + (spin.turns.length - digits.length)] || 0} delay={(digits.length - i) * 40} ink={ink} />);
    if (fromRight > 1 && fromRight % 3 === 1) groups.push(<Text key={"c" + i} style={{ fontSize: 19, lineHeight: H, color: ink, fontWeight: "700" }}>,</Text>);
  }
  return <View style={{ flexDirection: "row", direction: "ltr" }} accessible={false}>{value < 0 && <Text style={{ fontSize: 19, lineHeight: H, color: ink }}>-</Text>}{groups}</View>;
}

/** How long «+amount» stays above the counter when nothing moves (reduced motion). */
const GAIN_STILL = 2400;
/** The floating custody counter. `drop` (a number) makes «−amount» rise from it once; `gain` settles «+amount» above
 *  it once (cash that entered his custody), then lets it go. */
export function CustodyFab({ docked=false, value, currency, hidden, drop, gain = null, onPress, onLayoutWindow, nodeRef }: {
  docked?:boolean;
  value: number; currency: string; hidden: boolean; drop: { id: number; amount: number } | null;
  /** `landed`: the amount flew here and is already in place, so it only rests and leaves (no entrance of its own). */
  gain?: { id: number; amount: number; landed?: boolean } | null;
  onPress: () => void; onLayoutWindow?: (r: { x: number; y: number; width: number; height: number }) => void;
  /** The counter's own node, for a caller that measures where it is at the moment something flies to it. */
  nodeRef?: React.MutableRefObject<{ measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) => void } | null>;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const rise = useAnimatedValue(0), pop = useAnimatedValue(1);
  const gainIn = useAnimatedValue(0), gainOut = useAnimatedValue(0);
  // The gain that already left: it is drawn once, never again on a later render.
  const [gone, setGone] = useState<number | null>(null);
  const ref = useRef<React.ElementRef<typeof View>>(null);
  useEffect(() => {
    if (!gain) return;
    AccessibilityInfo.announceForAccessibility?.(`زادت عهدتك ${money(gain.amount, currency)}`);
    const id = gain.id;
    if (!motion) {
      // Still: the pill is simply there, long enough to read, then gone.
      gainIn.setValue(1); gainOut.setValue(0);
      const t = setTimeout(() => setGone(id), GAIN_STILL);
      return () => clearTimeout(t);
    }
    gainIn.setValue(gain.landed ? 1 : 0); gainOut.setValue(0);
    // 280 in + 920 read + 200 out = the kit's 1400 «brand» beat; the counter itself gives a small nod as the cash lands.
    const a = Animated.parallel([
      Animated.sequence([
        Animated.timing(gainIn, { toValue: 1, duration: gain.landed ? 0 : duration.enter, easing: ease.out, useNativeDriver: native }),
        Animated.delay(duration.brand - duration.enter - duration.exit),
        Animated.timing(gainOut, { toValue: 1, duration: duration.exit, easing: ease.out, useNativeDriver: native }),
      ]),
      Animated.sequence([
        Animated.timing(pop, { toValue: 1.06, duration: duration.press, easing: ease.out, useNativeDriver: native }),
        Animated.timing(pop, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }),
      ]),
    ]);
    // Gone: the fade is rewound while nothing is drawn, so the next gain is whole in its first frame.
    const leave = landRun(a, () => { setGone(id); gainOut.setValue(0); pop.setValue(1); }, duration.brand);
    return () => { leave(); pop.setValue(1); };
  }, [gain, motion, gainIn, gainOut, pop, currency]);
  useEffect(() => {
    if (!drop) return;
    AccessibilityInfo.announceForAccessibility?.(`نقصت عهدتك ${money(drop.amount, currency)}`);
    if (!motion) return;
    rise.setValue(0);
    Animated.parallel([
      Animated.timing(rise, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: native }),
      Animated.sequence([
        Animated.timing(pop, { toValue: 1.12, duration: 140, useNativeDriver: native }),
        Animated.spring(pop, { toValue: 1, speed: 16, bounciness: 10, useNativeDriver: native }),
      ]),
    ]).start();
  }, [drop, motion, rise, pop, currency]);
  return (
    <View pointerEvents="box-none" style={docked?{paddingHorizontal:12,paddingVertical:6,alignItems:"center",backgroundColor:colors.bg}:{ position:"absolute",left:16,bottom:18,alignItems:"flex-start" }}>
      {drop && !hidden && (
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 10, bottom: 54, opacity: motion ? rise.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 1, 0] }) : 1,
          transform: [{ translateY: motion ? rise.interpolate({ inputRange: [0, 1], outputRange: [6, -46] }) : 0 }] }}>
          <Text testID="custody-drop" style={{ color: colors.red, fontWeight: "700", fontSize: 18, fontVariant: ["tabular-nums"] }}>−{money(drop.amount, currency)}</Text>
        </Animated.View>
      )}
      {gain && !hidden && gain.id !== gone && (
        <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          // An amount that flew here is in place from its first frame (no entrance of its own): it takes over from
          // the flying chip without a gap. Otherwise it rises in.
          style={{ position: "absolute", left: 6, bottom: 56,
            opacity: gain.landed || !motion ? gainOut.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : Animated.multiply(gainIn, gainOut.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })),
            transform: gain.landed || !motion ? [] : [{ translateY: gainIn.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }, { scale: gainIn.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}>
          <View style={{ minHeight: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: "center", backgroundColor: colors.successFill, borderWidth: 1, borderColor: colors.green }}>
            <Text testID="custody-gain" numberOfLines={1} style={{ color: colors.green, fontWeight: "700", fontSize: 16, lineHeight: 28, fontVariant: ["tabular-nums"] }}>{"\u200e+" + money(gain.amount, currency)}</Text>
          </View>
        </Animated.View>
      )}
      <Animated.View style={{ transform: [{ scale: pop }] }}>
        <Pressable
          ref={(node) => { (ref as React.MutableRefObject<unknown>).current = node; if (nodeRef) nodeRef.current = node as never; }}
          testID="custody-fab"
          accessibilityRole="button"
          accessibilityLabel={hidden ? "عهدتك مخفية، افتح حسابي" : `عهدتك الآن ${money(value, currency)}، افتح حسابي`}
          onPress={onPress}
          onLayout={() => ref.current?.measureInWindow((x: number, y: number, width: number, height: number) => onLayoutWindow?.({ x, y, width, height }))}
          style={({ pressed }) => ({ flexDirection: "row-reverse", alignItems: "center", gap: 8, minHeight: 48, paddingHorizontal: 14, borderRadius: 24,
            backgroundColor: colors.navy, borderWidth: colors.dark ? 1 : 0, borderColor: colors.border, opacity: pressed ? 0.9 : 1, shadowColor: colors.shadow, shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 })}
        >
          <Text style={{ color: "#fff", fontSize: 12, opacity: 0.8 }}>عهدتك</Text>
          {hidden ? <Text style={{ color: "#fff", fontWeight: "700", fontSize: 19 }}>••••</Text> : <Odometer value={value} ink="#fff" />}
          {!hidden && <Text style={{ color: "#fff", fontSize: 12, opacity: 0.8 }}>{currency}</Text>}
        </Pressable>
      </Animated.View>
    </View>
  );
}
