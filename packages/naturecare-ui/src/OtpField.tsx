// The one-time code field that solves itself (owner's request of 9 December 2026, after the reel of a 3×2 code field
// that solves itself like a sliding puzzle and lands on a check). One real input carries the code (typing, paste, the
// keyboard's one-time-code suggestion, Android's SMS autofill); the six tiles only draw it.
//
// Entry: a ring glides to the active tile, a caret breathes in it, each digit lands with a small drop and a rising tick.
// Checking: the digits dim and the ring sweeps the tiles until the server answers.
// Wrong code: the tiles turn red and shake, the digits leave one by one from the last, and the caret returns home.
// Accepted: the tiles turn over one after another to show pieces of the NatureCare success picture (the gold ring of the
// emblem and an ivory check on forest green), one tile hides, the puzzle plays its scramble backwards slide by slide, the
// hidden piece returns, the gaps close into one card and it glows. `onSolved` then lets the screen say «تم التحقق».
// Waiting for the code to be sent: the ring breathes on the first tile.
// «متابعة» arrives as the gaps start closing (`onSolved`), and a tap on the tiles skips to the card: the solve plays at
// every sign-in, so it never holds her back (motion audit, 9 December 2026).
// Reduced motion (the app's setting or the system's): no shake, flip, slides, drop or glide; the card, the ring and the
// digits fade in place, and every state keeps its colour and words.
//
// The tiles are read left to right like the digits of a number, in both directions of the app. Sounds and haptics are
// the app's (SoundHandler, HapticHandler), so the user's preferences govern them. Needs reanimated and react-native-svg.
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import Animated, {
  Easing, ReduceMotion, cancelAnimation, interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withRepeat,
  withSequence, withTiming, type SharedValue,
} from "react-native-reanimated";
import { OTP_COLS, OTP_LENGTH, SWEEP_LOOP, cleanCode, nextCode, otpTimeline as T, scramble, slotOf } from "./otp.ts";
import { EASE_IN_OUT, EASE_OUT } from "./curves";
import type { HapticHandler } from "./haptics";
import type { SoundHandler } from "./sound";
import { useReduceMotion, useUITheme } from "./theme";

export type OtpPhase = "entry" | "checking" | "error" | "solved";

export type OtpFieldProps = {
  /** Sales flows arm WebOTP before dispatch. Other consumers retain the field listener. */
  externalReceiver?: boolean;
  value: string;
  onChange: (code: string) => void;
  /** Called once the sixth digit is in. */
  onComplete?: (code: string) => void;
  phase: OtpPhase;
  /** Bumped once per refused code: plays the shake and the clearing, then `onCleared`. */
  failure?: number;
  /** The digits have left after a refusal: clear `value` and go back to "entry". */
  onCleared?: () => void;
  /** The accepted code: called as the gaps start closing (or at once on a tap that skips the solve), so the screen's
   *  «تم التحقق» and its action arrive while the card forms. */
  onSolved?: () => void;
  /** The code is still being sent: the ring breathes on the first tile. */
  waiting?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Read by screen readers on the input, e.g. «رمز التحقق المكوّن من 6 أرقام». */
  label: string;
  haptic?: HapticHandler;
  sound?: SoundHandler;
  /** The largest tile (dp); tiles shrink to fit narrow screens. */
  maxTile?: number;
  /** A different puzzle per attempt (defaults to one per mount). */
  seed?: number;
  testID?: string;
};

export type OtpFieldHandle = { focus: () => void; blur: () => void };

const GAP = 10;
const PAD = 10;
const out = EASE_OUT;
const inOut = EASE_IN_OUT;
// Fades and colours always play: every movement below is gated by `reduced` (the app's setting or the system's), so
// Reduce Motion takes the movement away and keeps the answer, never both.
const tm = (to: number, duration: number, easing = out) => withTiming(to, { duration, easing, reduceMotion: ReduceMotion.Never });
const LOOP: number[] = [...SWEEP_LOOP];
const HOME = Array.from({ length: OTP_LENGTH }, (_, i) => i);

export const OtpField = forwardRef<OtpFieldHandle, OtpFieldProps>(function OtpField(props, ref) {
  const { value, onChange, onComplete, phase, failure = 0, onCleared, onSolved, waiting = false, disabled, autoFocus, label, haptic, sound,
    maxTile = 62, testID = "otp-field" } = props;
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus(), blur: () => input.current?.blur() }), []);
  const [width, setWidth] = useState(0);
  const size = width ? Math.max(42, Math.min(maxTile, Math.floor((width - PAD * 2 - GAP * (OTP_COLS - 1)) / OTP_COLS))) : maxTile;
  const [focused, setFocused] = useState(false);
  const code = cleanCode(value);
  const active = Math.min(code.length, OTP_LENGTH - 1);

  // ---- the puzzle, laid out once per accepted code ----
  const seedRef = useRef(props.seed ?? Math.floor(Math.random() * 1e9));
  const puzzle = useMemo(() => scramble(props.seed ?? seedRef.current, 8), [props.seed]);
  const [slots, setSlots] = useState<number[]>(() => Array.from({ length: OTP_LENGTH }, (_, i) => i));
  const [stage, setStage] = useState<"none" | "flip" | "play" | "merge" | "done">("none");
  const [holeHidden, setHoleHidden] = useState(false);
  const gap = useSharedValue(GAP);
  const corner = useSharedValue(theme.radius.md);
  const glow = useSharedValue(0);
  const card = useSharedValue(0);
  const shake = useSharedValue(0);
  const errorInk = useSharedValue(0);
  const [clearing, setClearing] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, fn: () => void) => { timers.current.push(setTimeout(fn, ms)); };
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  // «تم التحقق» once per accepted code, as the gaps start closing or on a skip.
  const told = useRef(false);
  const tell = () => { if (told.current) return; told.current = true; onSolved?.(); };
  // A tap on the tiles while the puzzle plays: straight to the card, its glow and the action.
  const finish = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setSlots(HOME); setHoleHidden(false); setStage("done");
    gap.set(tm(0, 160)); corner.set(tm(0, 160)); card.set(tm(1, 160));
    glow.set(withSequence(tm(1, T.glow * 0.45), tm(0.72, T.glow * 0.55, inOut)));
    sound?.("otp_ok"); haptic?.("success");
    tell();
  };

  // The accepted code: flip, hide, slide, return, merge, glow.
  useEffect(() => {
    if (phase !== "solved") { told.current = false; return; }
    timers.current.forEach(clearTimeout);
    timers.current = [];
    input.current?.blur();
    if (reduced) {
      setSlots(HOME);
      setStage("done");
      gap.set(0); corner.set(0);
      card.set(tm(1, 200));
      glow.set(1);
      sound?.("otp_ok"); haptic?.("success");
      later(260, tell);
      return;
    }
    setSlots([...puzzle.start]);
    setStage("flip");
    for (let i = 0; i < OTP_LENGTH; i++) later(i * T.flipStagger, () => { sound?.("otp_flip"); haptic?.("soft"); });
    let t = T.flipStagger * (OTP_LENGTH - 1) + T.flip + T.settle;
    later(t, () => setHoleHidden(true));
    t += T.holeOut;
    later(t, () => setStage("play"));
    puzzle.moves.forEach((move, k) => {
      later(t, () => {
        setSlots((now) => { const next = [...now]; next[move.tile] = move.to; return next; });
        sound?.("otp_slide", { index: k });
        haptic?.("selection");
      });
      t += T.slide + T.slideGap;
    });
    later(t, () => setHoleHidden(false));
    t += T.holeIn;
    later(t, () => {
      setStage("merge");
      gap.set(tm(0, T.merge, inOut));
      corner.set(tm(0, T.merge, inOut));
      sound?.("otp_merge"); haptic?.("medium");
      tell();
    });
    t += T.merge;
    later(t, () => {
      setStage("done");
      card.set(tm(1, 160));
      glow.set(withSequence(tm(1, T.glow * 0.45), tm(0.72, T.glow * 0.55, inOut)));
      sound?.("otp_ok"); haptic?.("success");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Back to entry (a new code after a resend): reset the picture.
  useEffect(() => {
    if (phase === "solved") return;
    if (stage !== "none") {
      timers.current.forEach(clearTimeout); timers.current = [];
      setStage("none"); setHoleHidden(false); setSlots(HOME);
      gap.set(GAP); corner.set(theme.radius.md); card.set(0); glow.set(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // A refused code: red, shake, the digits leave from the last, then the caret goes home.
  const lastFailure = useRef(failure);
  useEffect(() => {
    if (failure === lastFailure.current) return;
    lastFailure.current = failure;
    sound?.("otp_fail"); haptic?.("error");
    errorInk.set(tm(1, 120));
    if (!reduced) {
      shake.set(withSequence(tm(-10, 50), tm(9, 70, inOut), tm(-7, 70, inOut), tm(5, 70, inOut), tm(-2, 60, inOut), tm(0, 80)));
    }
    const hold = reduced ? 700 : T.shake + 260;
    const leave = reduced ? 0 : T.clearStep * OTP_LENGTH + 160;
    const id1 = setTimeout(() => setClearing(true), hold);
    const id2 = setTimeout(() => {
      setClearing(false);
      errorInk.set(tm(0, 220));
      onCleared?.();
      input.current?.focus();
    }, hold + leave);
    return () => { clearTimeout(id1); clearTimeout(id2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failure]);

  // ---- the ring: glides to the active tile; loops around the tiles while checking ----
  // Column and row move on their own, as the tiles do, so the step from the third tile to the fourth is one glide down
  // and back, never a run past the edge and a jump. The checking loop runs on the UI thread, at a constant pace.
  const ringTarget = waiting ? 0 : active;
  const ringCol = useSharedValue(slotOf(ringTarget).col);
  const ringRow = useSharedValue(slotOf(ringTarget).row);
  useEffect(() => {
    const at = slotOf(ringTarget);
    if (reduced) { ringCol.set(at.col); ringRow.set(at.row); return; }
    ringCol.set(tm(at.col, T.ring, inOut)); ringRow.set(tm(at.row, T.ring, inOut));
  }, [ringTarget, reduced, ringCol, ringRow]);
  const sweep = useSharedValue(-1);
  useEffect(() => {
    if (phase === "checking" && !reduced) {
      const from = Math.max(0, LOOP.indexOf(active));
      sweep.set(from);
      sweep.set(withRepeat(withTiming(from + OTP_LENGTH, { duration: T.sweep * OTP_LENGTH, easing: Easing.linear, reduceMotion: ReduceMotion.Never }), -1, false));
    } else { cancelAnimation(sweep); sweep.set(-1); }
    return () => cancelAnimation(sweep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, reduced]);
  const ringShown = (focused && phase === "entry" && !clearing) || phase === "checking" || (waiting && phase === "entry");
  const ringOpacity = useSharedValue(0);
  useEffect(() => {
    if (waiting && phase === "entry" && !reduced) ringOpacity.set(withRepeat(withSequence(tm(1, 700, inOut), tm(0.35, 700, inOut)), -1, false));
    else { cancelAnimation(ringOpacity); ringOpacity.set(tm(ringShown ? (waiting ? 0.7 : 1) : 0, 160)); }
    return () => cancelAnimation(ringOpacity);
  }, [ringShown, waiting, phase, reduced, ringOpacity]);

  // ---- typing ----
  const previous = useRef(code);
  const arrival = useRef<number[]>(Array(OTP_LENGTH).fill(0));
  if (previous.current !== code) {
    const before = previous.current.length;
    for (let i = before; i < code.length; i++) arrival.current[i] = (i - before) * T.flipStagger;
    previous.current = code;
  }
  // The code as the field last reported it: two keys can arrive before the screen hands the first one back as `value`.
  const latest = useRef(code);
  const given = useRef(code);
  if (given.current !== code) { given.current = code; latest.current = code; }
  const change = (text: string) => {
    if (disabled || phase !== "entry" || clearing) return;
    // In typing order whatever the native cursor did: the input has no controlled selection, which a slow phone could
    // put back stale between two keys (213456 instead of 123456).
    const prev = latest.current;
    const next = nextCode(prev, text);
    if (next === prev) return;
    latest.current = next;
    if (next.length > prev.length) {
      const pasted = next.length - prev.length > 1;
      if (pasted) for (let i = prev.length; i < next.length; i++) later((i - prev.length) * T.flipStagger, () => sound?.("otp_digit", { index: i }));
      else sound?.("otp_digit", { index: next.length - 1 });
      haptic?.("selection");
    } else haptic?.("light");
    onChange(next);
    if (next.length === OTP_LENGTH) onComplete?.(next);
  };

  // The browser (Chrome on Android): WebOTP reads the SMS whose last line is «@web.nature-care.net #123456» and fills
  // the code in, like a paste. Safari and the native apps use the input's one-time-code autofill instead.
  const latestChange = useRef(change);
  latestChange.current = change;
  useEffect(() => {
    if (props.externalReceiver || Platform.OS !== "web" || phase !== "entry" || disabled || typeof window === "undefined" || !("OTPCredential" in window)) return;
    const stop = new AbortController();
    const credentials = navigator.credentials as unknown as { get(o: object): Promise<{ code?: string } | null> };
    credentials.get({ otp: { transport: ["sms"] }, signal: stop.signal })
      .then((found) => { const next = cleanCode(found?.code ?? ""); if (next.length === OTP_LENGTH) latestChange.current(next); })
      .catch(() => {});
    return () => stop.abort();
  }, [phase, disabled, props.externalReceiver]);

  const gridW = size * OTP_COLS + GAP * (OTP_COLS - 1);
  const gridH = size * 2 + GAP;
  const trayStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const ringStyle = useAnimatedStyle(() => {
    const g = gap.get();
    let col = ringCol.get(), row = ringRow.get();
    const s = sweep.get();
    if (s >= 0) {
      const k = Math.floor(s), f = s - k;
      const a = LOOP[k % OTP_LENGTH], b = LOOP[(k + 1) % OTP_LENGTH];
      col = (a % OTP_COLS) + ((b % OTP_COLS) - (a % OTP_COLS)) * f;
      row = Math.floor(a / OTP_COLS) + (Math.floor(b / OTP_COLS) - Math.floor(a / OTP_COLS)) * f;
    }
    return { opacity: ringOpacity.get(), transform: [{ translateX: (GAP - g) + col * (size + g) - 3 }, { translateY: (GAP - g) / 2 + row * (size + g) - 3 }] };
  });
  const cardStyle = useAnimatedStyle(() => ({ opacity: card.get() }));
  const haloStyle = useAnimatedStyle(() => ({ opacity: glow.get() * 0.9, transform: [{ scale: 0.92 + glow.get() * 0.1 }] }));
  const status = phase === "solved" ? "تم قبول الرمز" : phase === "checking" ? "جارٍ التحقق من الرمز" : `تم إدخال ${code.length} من ${OTP_LENGTH}`;

  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={styles.host} testID={testID}>
      <Animated.View style={[styles.tray, { padding: PAD, borderRadius: theme.radius.lg, backgroundColor: theme.surfaceAlt, borderColor: theme.line }, trayStyle]}>
        <View style={{ width: gridW, height: gridH }} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {/* The halo behind the formed card. */}
          <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.lg, backgroundColor: theme.gold,
            boxShadow: `0 0 28px 6px ${theme.gold}` } as object, haloStyle]} />
          {Array.from({ length: OTP_LENGTH }, (_, i) => (
            <Tile key={i} index={i} size={size} char={code[i] ?? ""} slot={slots[i]} gap={gap} corner={corner} errorInk={errorInk}
              flipped={stage !== "none"} hidden={holeHidden && i === puzzle.hole} dim={phase === "checking"} clearing={clearing}
              caret={focused && phase === "entry" && !clearing && i === code.length} delay={arrival.current[i]} reduced={reduced} />
          ))}
          <Animated.View style={[styles.ring, { width: size + 6, height: size + 6, borderRadius: theme.radius.md + 3, borderColor: theme.brandFill ?? theme.brand,
            boxShadow: `0 0 0 3px ${theme.goldSoft}, 0 4px 14px rgba(15,74,43,0.22)` } as object, ringStyle]} />
          {/* One card once the gaps have closed: the same picture, without seams. */}
          {(stage === "done" || (reduced && phase === "solved")) && (
            <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.lg, overflow: "hidden" }, cardStyle]} testID={testID + "-card"}>
              <Picture width={gridW} height={gridH} />
            </Animated.View>
          )}
        </View>
        <TextInput
          ref={input}
          testID={testID + "-input"}
          value={code}
          onChangeText={change}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={!disabled && phase === "entry" && !clearing}
          autoFocus={autoFocus}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
          importantForAutofill="yes"
          autoCorrect={false}
          spellCheck={false}
          caretHidden
          contextMenuHidden={false}
          accessibilityLabel={label}
          accessibilityHint="اكتبي الأرقام أو الصقي الرمز من الرسالة."
          accessibilityValue={{ text: status }}
          style={[StyleSheet.absoluteFill, styles.input, Platform.OS === "web" && webInput]}
        />
        {phase === "solved" && !reduced && (stage === "flip" || stage === "play" || stage === "merge") && (
          // A tap skips the solve to the card. Screen readers already hear «تم التحقق», so it stays out of their way.
          <Pressable onPress={finish} style={StyleSheet.absoluteFill} testID={testID + "-skip"} accessible={false}
            importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
        )}
      </Animated.View>
    </View>
  );
});

type TileProps = {
  index: number; size: number; char: string; slot: number; gap: SharedValue<number>; corner: SharedValue<number>;
  errorInk: SharedValue<number>; flipped: boolean; hidden: boolean; dim: boolean; clearing: boolean; caret: boolean; delay: number; reduced: boolean;
};

function Tile({ index, size, char, slot, gap, corner, errorInk, flipped, hidden, dim, clearing, caret, delay, reduced }: TileProps) {
  const theme = useUITheme();
  const home = slotOf(index);
  const at = slotOf(slot);
  const col = useSharedValue(at.col);
  const row = useSharedValue(at.row);
  const flip = useSharedValue(0);
  const land = useSharedValue(char ? 1 : 0);
  const fade = useSharedValue(1);
  const dimmed = useSharedValue(0);
  const blink = useSharedValue(0);
  // A slide of the puzzle, or the jump to the scrambled start while the tile still faces down.
  useEffect(() => {
    const now = slotOf(slot);
    if (flipped && !reduced && flip.get() >= 0.5) {
      col.set(tm(now.col, T.slide, inOut)); row.set(tm(now.row, T.slide, inOut));
    } else { col.set(now.col); row.set(now.row); }
  }, [slot, flipped, reduced, col, row, flip]);
  useEffect(() => {
    if (flipped) flip.set(reduced ? 1 : withDelay(index * T.flipStagger, tm(1, T.flip, inOut)));
    else { cancelAnimation(flip); flip.set(0); }
  }, [flipped, reduced, index, flip]);
  // The scrambled start is taken while the tile is still facing the digit, then the face turns.
  useEffect(() => {
    if (!flipped || reduced) return;
    const id = setTimeout(() => { const now = slotOf(slot); col.set(now.col); row.set(now.row); }, index * T.flipStagger + T.flip / 2);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipped]);
  useEffect(() => {
    if (char) { land.set(0); land.set(withDelay(reduced ? 0 : delay, tm(1, T.digit))); fade.set(1); }
    else land.set(0);
  }, [char, delay, reduced, land, fade]);
  useEffect(() => {
    if (clearing && char) fade.set(withDelay((OTP_LENGTH - 1 - index) * T.clearStep, tm(0, 140)));
    if (!clearing) fade.set(1);
  }, [clearing, char, index, fade]);
  useEffect(() => { dimmed.set(tm(dim ? 1 : 0, 180)); }, [dim, dimmed]);
  useEffect(() => {
    if (caret && !reduced) blink.set(withRepeat(withSequence(tm(1, 420, inOut), tm(0.15, 420, inOut)), -1, false));
    else { cancelAnimation(blink); blink.set(caret ? 1 : 0); }
    return () => cancelAnimation(blink);
  }, [caret, reduced, blink]);
  const holeOp = useSharedValue(1);
  useEffect(() => { holeOp.set(tm(hidden ? 0 : 1, hidden ? T.holeOut : T.holeIn)); }, [hidden, holeOp]);

  const box = useAnimatedStyle(() => {
    const g = gap.get();
    return {
      width: size, height: size, borderRadius: corner.get(), opacity: holeOp.get(),
      transform: [
        { translateX: (GAP - g) + col.get() * (size + g) },
        { translateY: (GAP - g) / 2 + row.get() * (size + g) },
        { scale: 0.86 + holeOp.get() * 0.14 },
      ],
    };
  });
  const front = useAnimatedStyle(() => ({
    opacity: flip.get() < 0.5 ? 1 : 0,
    borderRadius: corner.get(),
    backgroundColor: interpolateColor(errorInk.get(), [0, 1], [theme.surface, theme.dangerSoft]),
    borderColor: interpolateColor(errorInk.get(), [0, 1], [theme.fieldLine ?? theme.inkSoft, theme.danger]),
    transform: [{ perspective: 600 }, { rotateY: `${flip.get() * 180}deg` }],
  }));
  const back = useAnimatedStyle(() => ({
    opacity: flip.get() >= 0.5 ? 1 : 0,
    borderRadius: corner.get(),
    transform: [{ perspective: 600 }, { rotateY: `${flip.get() * 180 - 180}deg` }],
  }));
  // Reduced motion: the digit fades in and out in place, without the drop or the shrink.
  const digit = useAnimatedStyle(() => ({
    opacity: land.get() * fade.get() * (1 - dimmed.get() * 0.45),
    transform: reduced ? [{ translateY: 0 }, { scale: 1 }]
      : [{ translateY: (1 - land.get()) * -8 + (1 - fade.get()) * 6 }, { scale: 1.22 - land.get() * 0.22 - (1 - fade.get()) * 0.3 }],
  }));
  const caretStyle = useAnimatedStyle(() => ({ opacity: blink.get() }));
  const dot = useAnimatedStyle(() => ({ opacity: (1 - land.get()) * 0.45 }));
  const full = { width: size * OTP_COLS, height: size * 2 };
  return (
    <Animated.View style={[styles.tile, box]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.face, { borderWidth: 1.5 }, front]}>
        <Animated.View style={[styles.dot, { backgroundColor: theme.inkSoft }, dot]} />
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, digit]}>
          <Text allowFontScaling={false} style={{ color: theme.ink, fontFamily: theme.font.bold, fontSize: Math.round(size * 0.46), lineHeight: Math.round(size * 0.62),
            writingDirection: "ltr", textAlign: "center", fontVariant: ["tabular-nums"] }}>{char}</Text>
        </Animated.View>
        {caret && <Animated.View style={[styles.caret, { height: size * 0.42, backgroundColor: theme.brandFill ?? theme.brand }, caretStyle]} />}
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.face, { overflow: "hidden" }, back]}>
        <View style={{ position: "absolute", left: -home.col * size, top: -home.row * size, ...full }}>
          <Picture width={full.width} height={full.height} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/** The success picture: forest green, the emblem's gold ring and an ivory check. Cut into six pieces by the tiles. */
function Picture({ width, height }: { width: number; height: number }) {
  const theme = useUITheme();
  const id = useRef("otp" + Math.random().toString(36).slice(2, 8)).current;
  const cx = width / 2, cy = height / 2, r = height * 0.33;
  const stroke = Math.max(4, height * 0.055);
  const check = `M${cx - r * 0.42} ${cy + r * 0.02} L${cx - r * 0.1} ${cy + r * 0.34} L${cx + r * 0.46} ${cy - r * 0.3}`;
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={id} x1="1" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={theme.heroTo} />
          <Stop offset="1" stopColor={theme.heroFrom} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill={`url(#${id})`} />
      <Circle cx={cx} cy={cy} r={r * 1.32} fill={theme.gold} opacity={0.08} />
      <Circle cx={cx} cy={cy} r={r} stroke={theme.gold} strokeWidth={stroke} fill="none" />
      <Path d={check} stroke={theme.onHero} strokeWidth={stroke * 1.25} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  host: { alignSelf: "stretch", alignItems: "center" },
  tray: { borderWidth: 1 },
  tile: { position: "absolute", left: 0, top: 0 },
  face: { backfaceVisibility: "hidden" },
  center: { alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", width: 6, height: 6, borderRadius: 3, top: "50%", left: "50%", marginTop: -3, marginLeft: -3 },
  caret: { position: "absolute", width: 2, borderRadius: 1, top: "29%", left: "50%", marginLeft: -1 },
  ring: { position: "absolute", left: 0, top: 0, borderWidth: 2 },
  input: { opacity: 0.015, color: "transparent", fontSize: 16, textAlign: "center" },
});
// The browser: no caret, outline or text of the real input over the tiles.
const webInput = { caretColor: "transparent", outlineStyle: "none", cursor: "text" } as object;
