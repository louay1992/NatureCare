import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { LANDING_GRACE, landFade } from "@naturecare/ui/src/readableFade";
import { WheelMedallion } from "./WheelMedallion";
import { usePalette } from "../../design/Theme";
import { Txt } from "../../design/kit";
import { maskMoney } from "../storefront/club";
import { ActionPressable } from "../../design/ActionPressable";
import { useAppActive } from "../../design/icons/runtime";
import { useReducedMotionSetting } from "../../design/motion";
import { useSound } from "../../sound/SoundProvider";
import type { WheelPrize } from "./rewardWheel";
import { WheelFace, WheelGlint, WheelPin, WheelRim, type WheelSeason } from "./WheelEnamel";
import { sectorAtPin, wheelPercent, wheelSectors, wheelStop } from "./wheelSectors";

export type WheelDialPrize = WheelPrize;
type WheelDialDraw = { id: string; prize_id: string };
type Plan = { draw: string; stop: number };
const SPIN_MS = 3150;

/** A draw is already paid. The sheet supplies the server's pre-debit sectors
 *  until onSettled, then the new odds. Only the face turns under the pin. */
export function RewardWheelDial({ prizes, draw, skip, hidden = false, season = "classic", onPress,
  disabled = false, sound = true, onSettled }: {
  prizes: readonly WheelDialPrize[];
  draw?: WheelDialDraw | null;
  skip: boolean;
  hidden?: boolean;
  season?: WheelSeason;
  onPress?: () => void;
  disabled?: boolean;
  sound?: boolean;
  onSettled: () => void;
}) {
  const c = usePalette();
  const [reading,read]=useState<{id:string;index:number}>();
  const stop=useSharedValue(0);
  const reduced = useReducedMotionSetting();
  const active = useAppActive();
  const play = useSound();
  const angle = useSharedValue(0);
  const gleam = useSharedValue(0);
  const flick = useSharedValue(0);
  const [width, setWidth] = useState(0);
  const {height}=useWindowDimensions();
  const limit=Math.max(246,Math.min(340,Math.floor(height*.41)));
  const unit = (width || 304) / 360;
  const planned = useRef<Plan | null>(null);
  const completed = useRef<string | null>(null);
  const callback = useRef(onSettled);
  const audio = useRef(play);
  const drawId = draw?.id;
  const slices = useMemo(() => wheelSectors(prizes), [prizes]);
  const stopsAt = slices.findIndex(({ prize }) => prize.id === draw?.prize_id);
  const landed = slices[stopsAt];
  const target = landed?.mid;
  const edges = useMemo(() => slices.map(s => s.start), [slices]);
  const moving = !!drawId && !skip && !reduced && active && target !== undefined;

  useEffect(() => { callback.current = onSettled; }, [onSettled]);
  useEffect(() => { audio.current = sound && active && !skip && !reduced ? play : () => {}; }, [active, play, reduced, skip, sound]);

  const settle = useCallback((drawKey: string) => {
    if (planned.current?.draw !== drawKey || completed.current === drawKey) return;
    completed.current = drawKey;
    callback.current();
  }, []);
  const tick = useCallback((drawKey: string) => {
    if (planned.current?.draw === drawKey && completed.current !== drawKey) audio.current("otp_flip");
  }, []);

  // Track actual wedge edges at the fixed pin. This stays in sync on dropped
  // frames, unlike a fixed timer. The app's audio gate limits fast clicks.
  useAnimatedReaction(() => {
    if (!moving || !drawId || !edges.length) return -1;
    return sectorAtPin(angle.get(), edges);
  }, (next, prev) => {
    if (next < 0 || prev == null || prev < 0 || next === prev || !drawId) return;
    flick.set(withSequence(ReduceMotion.System, withTiming(-8, { duration: 26 }), withTiming(0, { duration: 87 })));
    scheduleOnRN(tick, drawId);
  }, [drawId, edges, moving, tick]);

  const display=useCallback((id:string,index:number)=>{
    if(planned.current?.draw===id && completed.current!==id)read({id,index});
  },[]);
  useAnimatedReaction(()=>{
    const left=stop.get()-angle.get();
    return moving&&left>=0&&left<=58&&stop.get()>0?sectorAtPin(angle.get(),edges):-1;
  },(i,prev)=>{
    if(drawId&&i>=0&&prev!==i)scheduleOnRN(display,drawId,i);
  },[moving,drawId,edges,display,stop,angle]);

  useEffect(() => {
    gleam.set(0);
    if (!drawId) {
      planned.current = null;
      stop.set(0);
      angle.set(0);
      flick.set(0);
      return;
    }
    let plan = planned.current;
    if (plan?.draw !== drawId) {
      const current = angle.get();
      plan = { draw: drawId, stop: target == null ? current : wheelStop(current, target) };
      planned.current = plan;
      if (moving && completed.current !== drawId) audio.current("toss_throw", { intensity: .68 });
    }
    if (!moving || completed.current === drawId) {
      angle.set(plan.stop);
      flick.set(0);
      settle(drawId);
      return;
    }
    stop.set(plan.stop);
    // Her prize is told after the spin and its gleam, and even if their end never is: the wheel then stands at the prize.
    return landFade(ended => {
      angle.set(withTiming(plan.stop, {
        duration: SPIN_MS, easing: Easing.bezier(.35, .01, .15, 1), reduceMotion: ReduceMotion.System,
      }, finished => {
        if (finished) {
          gleam.set(withSequence(ReduceMotion.System, withTiming(1, { duration: 110 }),
            withTiming(.16, { duration: 170 }, done => {
              if (done) scheduleOnRN(ended);
            })));
        }
      }));
      return () => { cancelAnimation(angle); cancelAnimation(flick); cancelAnimation(gleam); };
    }, () => {
      angle.set(plan.stop);
      read(now => now?.id === drawId && now.index === stopsAt ? now : { id: drawId, index: stopsAt });
      settle(drawId);
    }, SPIN_MS + 280 + LANDING_GRACE);
  }, [angle, drawId, flick, gleam, moving, settle, stopsAt, target, stop]);

  const rotation = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.get()}deg` }] }));
  const pointer = useAnimatedStyle(() => ({ transform: [{ rotate: `${flick.get()}deg` }] }));
  const sparkle = useAnimatedStyle(() => ({ opacity: gleam.get() }));
  const hub = Math.max(48, unit * 99.72);
  const pressDisabled = disabled || !!drawId || !onPress || !slices.length;
  const sector=reading && reading.id===drawId ? slices[reading.index] : undefined;
  return <><View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={[s.dial,{maxWidth:limit,maxHeight:limit}]}>
    <View pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={slices.length ? "قرص الجوائز" : "قرص الجوائز، لا جوائز متاحة حالياً"}
      testID="reward-wheel-dial" style={StyleSheet.absoluteFill}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <WheelRim />
        <Animated.View style={[StyleSheet.absoluteFill, rotation]}>
          <WheelFace angle={angle} slices={slices} season={season} hidden={hidden} unit={unit} />
        </Animated.View>
        {moving && landed && <Animated.View style={[StyleSheet.absoluteFill, sparkle]}>
          <WheelGlint sweep={landed.sweep} />
        </Animated.View>}
        <Animated.View style={[s.pointer, { width: 44 * unit, height: 48 * unit }, pointer]}>
          <WheelPin />
        </Animated.View>
      </View>
    </View>
    <ActionPressable onPress={onPress} disabled={pressDisabled} testID="reward-wheel-hub"
      accessibilityRole="button" accessibilityLabel="تدوير القرص من الزهرة" accessibilityState={{ disabled: pressDisabled }}
      style={({ pressed }) => [s.center, { width: hub, height: hub, borderRadius: hub / 2 },
        pressed && !pressDisabled && (reduced ? s.quiet : s.depressed)]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <WheelMedallion draw={moving?drawId:undefined} size={hub} gleam={gleam}/>
      </View>
    </ActionPressable>
  </View>
  {moving && <Txt testID="wheel-pointer-reading" kind="small" style={{textAlign:"center",color:c.heroAccent,marginTop:6}}>
    {sector ? maskMoney(sector.prize.label,hidden)+" · "+wheelPercent(sector.percent) : "القرص يدور…"}
  </Txt>}</>;
}

const s = StyleSheet.create({
  // Cap *both* axes: Yoga resolves aspectRatio before maxWidth on Android.
  dial: { width: "100%", aspectRatio: 1, alignSelf: "center", justifyContent: "center", alignItems: "center", ...(Platform.OS !== "web" && { direction: "ltr" as const }) },
  center: { alignItems: "center", justifyContent: "center" },
  pointer: { position: "absolute", top: 0, alignSelf: "center", transformOrigin: "50% 33%" },
  depressed: { transform: [{ scale: .94 }] },
  quiet: { opacity: .75 },
});
