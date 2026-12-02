import React, { forwardRef, useEffect, useMemo, useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, View, type PointerEvent } from "react-native";
import Animated, {
  Easing, FadeIn, ReduceMotion, cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronDown, CircleCheck, HandCoins, LockKeyhole, TrendingUp, Wallet as WalletIcon } from "lucide-react-native";
import { Txt } from "../../../design/kit";
import { formatMoney } from "../../../design/format";
import { font, radius, space } from "../../../design/tokens";
import { themedStyles, usePalette } from "../../../design/Theme";
import { useFeedback, useImpact } from "../../../design/Feedback";
import { BrandLoading } from "../../../design/BrandLoading";
import { rtlRow } from "../../storefront/controls";
import type { WalletStatement } from "../../storefront/walletRecords";
import { PumpCounter } from "./PumpCounter";

// The balance card: the amount as a running meter, what came in this month (the motivating line), what is held and the
// pickup minimum. Each time «طلبات القبض» opens, a gold tag falls on a cord from the brass pin at the card's top-left,
// bounces on the cord and swings like a pendulum for a few seconds before it settles. Pulling it stretches the cord and
// drags the card with it; past the catch the card starts to turn, and letting go turns it over into the pickup composer.
// The tag can be caught mid-swing, and a tap opens it too (touch and screen readers).

const EARNINGS = new Set(["order_profit", "admin_reward", "team_reward_in", "deposit", "admin_deposit"]);
export function earnedLastMonth(statement: WalletStatement | null) {
  if (!statement) return 0;
  const since = Date.now() - 30 * 86400000;
  return statement.entries.reduce((sum, entry) => sum + (EARNINGS.has(entry.kind) && entry.amount > 0 && Date.parse(entry.at) >= since ? entry.amount : 0), 0);
}

const ANCHOR = 30; // the pin: distance from the card's left edge
const CATCH = 112; // pull distance that opens a new pickup
const CORD_MAX = 800; // the cord's drawn length; its visible length is a scale of it
const BOB = 46; // the round weight on the cord
const GAP = 30; // room under the card; the weight hangs half over the card's edge
// Pendulum: amplitude (deg), decay (s), period (s). Settles in about four seconds.
const SWING = { amplitude: 17, decay: 1.25, period: 1.18, end: 4.4 };

function swingAt(t: number) {
  "worklet";
  if (t <= 0 || t >= SWING.end) return 0;
  return SWING.amplitude * Math.exp(-t / SWING.decay) * Math.sin((2 * Math.PI * t) / SWING.period);
}

function ropeGeometry(pullValue: number, dropValue: number, restValue: number, t: number, handAngle: number) {
  "worklet";
  const p = Math.max(-12, pullValue);
  const dip = Math.max(0, Math.min(p, 190)) * 0.05; // the card dips with the pull, and the pin with it
  const length = Math.max(0, restValue * Math.min(dropValue, 1.07) + p);
  return { p, dip, length, angle: swingAt(t) + handAngle };
}

export const BalanceCard = forwardRef<React.ComponentRef<typeof View>, {
  statement: WalletStatement | null; loading: boolean; hidden: boolean; pickups: boolean; active: boolean; pending: boolean; disabledReason: string;
  open: () => void; away?: boolean; grab?: () => void;
}>(function BalanceCard({ statement, loading, hidden, pickups, active, away, pending, disabledReason, open, grab }, ref) {
  const styles = useStyles();
  const ready = !!statement && !disabledReason;
  const showTag = pickups && !!statement;
  const pull = useSharedValue(0);
  // The card is held by the pin: it dips and leans with the pull, and past the catch it begins to turn over.
  const tilt = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(pull.get(), 190));
    return { transform: [{ perspective: 900 }, { translateY: p * 0.05 }, { rotateZ: `${-(p / 190) * 1.4}deg` },
      { rotateY: `${interpolate(p, [CATCH * 0.75, CATCH + 60], [0, -13], "clamp")}deg` }] };
  });
  return (
    <View style={[styles.wrap, showTag && styles.wrapWithTag, away && styles.away]}>
      <Animated.View entering={FadeIn.duration(260).reduceMotion(ReduceMotion.System)}>
        <Animated.View style={tilt}>
          <View ref={ref} collapsable={false}>
            <BalanceFace statement={statement} loading={loading} hidden={hidden} ready={ready} withCord={showTag} />
          </View>
          {showTag && <View pointerEvents="none" style={styles.pin}><View style={styles.pinHead} /></View>}
        </Animated.View>
      </Animated.View>
      {showTag && <RopeTag grab={grab} active={active} pull={pull} disabled={!pending && !!disabledReason} pending={pending} open={open} />}
    </View>
  );
});

/** The card's face, shared by the live card and the copy that turns over into the pickup composer. */
export function BalanceFace({ statement, loading, hidden, ready, withCord }: { statement: WalletStatement | null; loading: boolean; hidden: boolean; ready: boolean; withCord: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const earned = useMemo(() => earnedLastMonth(statement), [statement]);
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const showTag = withCord;
  return (
    <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[styles.card, showTag && styles.cardWithCord]}>
              <View pointerEvents="none" style={[styles.glow, styles.glowTop]} />
              <View pointerEvents="none" style={[styles.glow, styles.glowBottom]} />
              <View style={styles.headRow}>
                <View style={styles.iconChip}><WalletIcon size={18} color={color.heroFrom} aria-hidden /></View>
                <Txt kind="small" tone="onHero" style={styles.flex}>رصيدك المتاح</Txt>
                {ready && <View style={styles.readyBadge}><CircleCheck size={13} color={color.heroFrom} aria-hidden /><Txt kind="caption" style={styles.readyText}>جاهز للقبض</Txt></View>}
              </View>
              {statement ? <View style={styles.amount}><PumpCounter value={statement.balance} hidden={hidden} color={color.onHero} size={38} /></View>
                : loading ? <BrandLoading compact size={32} onHero label="نحمّل رصيدك وحركاتك…" />
                : <Txt kind="title" tone="onHero">الرصيد غير متاح</Txt>}
              {statement && <View style={styles.motivation}>
                <TrendingUp size={15} color={color.gold} aria-hidden />
                <Txt kind="caption" style={styles.motivationText} numberOfLines={1}>
                  {earned > 0 ? (hidden ? "أضفتِ أرباحاً خلال ٣٠ يوماً" : `+${formatMoney(earned)} خلال ٣٠ يوماً`) : "كل طلب مسلّم يضيف إلى رصيدك"}
                </Txt>
              </View>}
              {statement && <View style={styles.stats}>
                <View style={styles.stat}>
                  <View style={styles.statHead}><LockKeyhole size={13} color={color.heroMuted} aria-hidden /><Txt kind="caption" tone="onHero" style={styles.dim}>محجوز للقبض</Txt></View>
                  <Txt kind="small" tone="onHero" style={styles.bold}>{money(statement.held)}</Txt>
                </View>
                <View style={styles.stat}>
                  <View style={styles.statHead}><HandCoins size={13} color={color.heroMuted} aria-hidden /><Txt kind="caption" tone="onHero" style={styles.dim}>الحد الأدنى للقبض</Txt></View>
                  <Txt kind="small" tone="onHero" style={styles.bold}>{money(statement.settings?.min ?? 0)}</Txt>
                </View>
              </View>}
    </LinearGradient>
  );
}

function RopeTag({ grab, active, pull, disabled, pending, open }: { grab?: () => void; active: boolean; pull: SharedValue<number>; disabled: boolean; pending: boolean; open: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotion();
  const tick = useFeedback();
  const impact = useImpact();
  const drop = useSharedValue(reduced ? 1 : 0);
  const time = useSharedValue(SWING.end); // pendulum clock; at SWING.end it hangs still
  const hand = useSharedValue(0); // angle given by the finger, and the swing left after release
  const bob = useSharedValue(0);
  const looping = useSharedValue(0);
  const rest = useSharedValue(180);
  const armedNow = useSharedValue(false);
  const [armed, setArmed] = useState(false);
  // Every arrival on «طلبات القبض»: fall from the pin (gravity, then a bounce on the cord), swing, settle, one tug.
  useEffect(() => {
    if (!active) { cancelAnimation(time); time.set(SWING.end); drop.set(reduced ? 1 : 0); pull.set(0); hand.set(0); return; }
    if (reduced) { drop.set(1); return; }
    drop.set(0);
    hand.set(0);
    drop.set(withSequence(withTiming(1.07, { duration: 380, easing: Easing.in(Easing.quad) }), withSpring(1, { duration: 700, dampingRatio: 0.3 })));
    time.set(0);
    time.set(withDelay(330, withTiming(SWING.end, { duration: SWING.end * 1000, easing: Easing.linear })));
    pull.set(withDelay(330 + SWING.end * 1000 + 300, withSequence(withTiming(18, { duration: 220, easing: Easing.out(Easing.quad) }), withSpring(0, { duration: 900, dampingRatio: 0.3 }))));
  }, [active, reduced, drop, time, pull, hand]);
  useEffect(() => {
    if (reduced || !active) { bob.set(0); return; }
    // About ten seconds of the arrow cycle on each arrival, then the arrow rests visible: no perpetual loop over a list
    // the buyer is reading.
    bob.set(0);
    looping.set(1);
    bob.set(withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), 8, false, (finished) => {
      if (finished) { bob.set(0.5); looping.set(0); }
    }));
  }, [active, reduced, bob, looping]);
  const responder = useMemo(() => {
    const release = (vy: number) => {
      const reached = !disabled && (pull.get() >= CATCH || (vy > 1.1 && pull.get() > CATCH * 0.45));
      armedNow.set(false);
      setArmed(false);
      if (reached) {
        impact(true);
        hand.set(withTiming(0, { duration: 160 }));
        pull.set(withTiming(CATCH + 48, { duration: 150, easing: Easing.out(Easing.quad) }));
        setTimeout(() => {
          open();
          setTimeout(() => pull.set(withTiming(0, { duration: 200 })), 420);
        }, 130);
      } else {
        // The cord recoils with the release velocity, and the tag swings a few times on the way back.
        pull.set(withSpring(0, { duration: 560, dampingRatio: 0.38, velocity: -vy * 1000, reduceMotion: ReduceMotion.System }));
        hand.set(withSpring(0, { duration: 2200, dampingRatio: 0.16, reduceMotion: ReduceMotion.System }));
      }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > 4 || Math.abs(g.dx) > 6,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        grab?.();
        // Caught mid-swing: keep the angle it had and stop the clock.
        const now = swingAt(time.get()) + hand.get();
        cancelAnimation(time); time.set(SWING.end);
        cancelAnimation(pull);
        hand.set(now);
      },
      onPanResponderMove: (_, g) => {
        // 1:1 until the catch, then rubber-band resistance; pushing up only gives a little.
        const value = g.dy < 0 ? g.dy * 0.2 : g.dy <= CATCH ? g.dy : CATCH + (g.dy - CATCH) * 0.35;
        pull.set(Math.max(-12, value));
        const length = rest.get() + Math.max(0, value);
        hand.set(Math.max(-28, Math.min(28, (Math.atan2(g.dx, length) * 180) / Math.PI)));
        const nowArmed = value >= CATCH && !disabled;
        if (nowArmed !== armedNow.get()) {
          armedNow.set(nowArmed);
          setArmed(nowArmed);
          if (nowArmed) tick();
        }
      },
      onPanResponderRelease: (_, g) => release(g.vy),
      onPanResponderTerminate: () => release(0),
    });
  }, [disabled, open, tick, impact, pull, hand, time, rest, armedNow, grab]);
  const cord = useAnimatedStyle(() => {
    const { p, dip, length, angle } = ropeGeometry(pull.get(), drop.get(), rest.get(), time.get(), hand.get());
    // A fixed-height cord stretched from its top with scaleY: composite-only, no layout pass per frame.
    return { opacity: drop.get() > 0.02 ? 1 : 0,
      transform: [{ translateY: dip }, { rotate: `${-angle}deg` }, { scaleX: 1 - Math.min(0.45, Math.max(0, p) / 330) }, { scaleY: length / CORD_MAX }] };
  });
  const tag = useAnimatedStyle(() => {
    const { p, dip, length, angle } = ropeGeometry(pull.get(), drop.get(), rest.get(), time.get(), hand.get());
    const radians = (angle * Math.PI) / 180;
    return {
      opacity: Math.min(1, drop.get() * 2.2),
      transform: [{ translateX: length * Math.sin(radians) }, { translateY: dip + length * Math.cos(radians) }, { rotate: `${-angle * 0.85}deg` },
        { scale: 1 + Math.min(0.05, Math.max(0, p) / 2000) }],
    };
  });
  // The arrow appears at the top of the weight, slides down and fades out, again and again; a soft halo breathes with it.
  const chevron = useAnimatedStyle(() => {
    const v = bob.get();
    return reduced || armedNow.get() || disabled || !looping.get() ? { opacity: 1, transform: [{ translateY: 0 }] }
      : { opacity: Math.sin(Math.PI * v), transform: [{ translateY: -8 + 16 * v }] };
  });
  const halo = useAnimatedStyle(() => ({ opacity: reduced || disabled ? 0 : 0.35 * (1 - bob.get()) * looping.get(), transform: [{ scale: 1 + bob.get() * 0.55 }] }));
  // On the web the pointer is captured only once a drag starts, so a plain tap still reaches the button.
  const holdDrag = (event: PointerEvent) => {
    if (event.nativeEvent.buttons) (event.currentTarget as unknown as Element).setPointerCapture?.(event.nativeEvent.pointerId);
  };
  return (
    <View pointerEvents="box-none" style={styles.ropeLayer} onLayout={(event) => rest.set(Math.max(60, event.nativeEvent.layout.height - BOB - 4))}>
      <Animated.View pointerEvents="none" style={[styles.cord, cord]} />
      <Animated.View {...responder.panHandlers} onPointerMove={Platform.OS === "web" ? holdDrag : undefined} style={[styles.bobHolder, tag]}>
        <View pointerEvents="none" style={styles.eyelet} />
        <Animated.View pointerEvents="none" style={[styles.halo, halo]} />
        <Pressable accessibilityRole="button" accessibilityLabel={pending ? "التحقق من طلب القبض" : "طلب قبض جديد"}
          accessibilityHint="اسحبي الزر الذهبي للأسفل أو اضغطي مرتين لإنشاء طلب قبض" accessibilityState={{ disabled }}
          disabled={disabled} onPress={() => { grab?.(); impact(); open(); }} hitSlop={6} pressRetentionOffset={16}
          style={({ pressed }) => [styles.bob, armed && styles.bobArmed, disabled && styles.bobDisabled, pressed && { transform: [{ scale: 0.94 }] }]}>
          <View pointerEvents="none" style={styles.bobShine} />
          <Animated.View style={chevron}>
            {disabled ? <LockKeyhole size={18} color={color.heroFrom} aria-hidden /> : <ChevronDown size={24} strokeWidth={2.6} color={armed ? color.onBrand : color.heroFrom} aria-hidden />}
          </Animated.View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  wrap: { position: "relative", zIndex: 10 },
  wrapWithTag: { paddingBottom: GAP },
  away: { opacity: 0 },
  card: { borderRadius: radius.xl, padding: space.lg, gap: space.sm, overflow: "hidden" },
  cardWithCord: { paddingLeft: ANCHOR + space.lg },
  glow: { position: "absolute", borderRadius: 999 },
  glowTop: { width: 220, height: 220, top: -120, left: -70, backgroundColor: color.gold, opacity: 0.16 },
  glowBottom: { width: 160, height: 160, bottom: -90, right: -40, backgroundColor: color.onHero, opacity: 0.06 },
  headRow: { ...rtlRow, gap: space.sm },
  iconChip: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: color.gold, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  readyBadge: { ...rtlRow, gap: 4, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: color.goldSoft },
  readyText: { color: color.heroFrom, fontFamily: font.bold },
  amount: { alignItems: "flex-end", paddingVertical: 2 },
  motivation: { ...rtlRow, gap: 6, alignSelf: "flex-end", paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: "rgba(212,170,92,0.16)" },
  motivationText: { color: color.goldSoft, fontFamily: font.bold },
  stats: { ...rtlRow, gap: space.sm, marginTop: space.xs },
  stat: { flex: 1, minWidth: 0, gap: 2, padding: space.sm, borderRadius: radius.md, backgroundColor: "rgba(255,250,240,0.08)" },
  statHead: { ...rtlRow, gap: 4 },
  dim: { opacity: 0.8 },
  bold: { fontFamily: font.bold },
  // A brass pin on the card's top edge; the cord hangs from it.
  pin: { position: "absolute", top: -7, left: ANCHOR - 8, width: 16, height: 16, borderRadius: 8, backgroundColor: color.goldInk, alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 3 },
  pinHead: { width: 9, height: 9, borderRadius: 5, backgroundColor: color.gold, borderWidth: 1.5, borderColor: color.goldSoft },
  ropeLayer: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  cord: { position: "absolute", top: 0, left: ANCHOR - 1.5, width: 3, height: CORD_MAX, backgroundColor: color.gold, borderLeftWidth: 1, borderLeftColor: color.goldInk, transformOrigin: "50% 0%", zIndex: 1 },
  bobHolder: { position: "absolute", left: ANCHOR - BOB / 2, top: 0, width: BOB, height: BOB, transformOrigin: `${BOB / 2}px 0px`, zIndex: 3 },
  eyelet: { position: "absolute", top: -5, left: BOB / 2 - 5, width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: color.goldInk, zIndex: 1 },
  halo: { position: "absolute", top: 0, left: 0, width: BOB, height: BOB, borderRadius: BOB / 2, backgroundColor: color.gold },
  bob: { width: BOB, height: BOB, borderRadius: BOB / 2, alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: color.gold,
    borderWidth: 2, borderColor: color.goldSoft, shadowColor: "#000", shadowOpacity: 0.28, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  bobShine: { position: "absolute", top: 4, left: 9, width: 16, height: 9, borderRadius: 8, backgroundColor: "#fff", opacity: 0.35, transform: [{ rotate: "-25deg" }] },
  bobArmed: { backgroundColor: color.brand, borderColor: color.gold },
  bobDisabled: { opacity: 0.6 },
}));
