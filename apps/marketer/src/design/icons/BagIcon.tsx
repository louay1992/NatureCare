// «حقيبة NatureCare الحيّة» (brief §6). The handle (the basket's handles, the box's lid) moves on its own pivot; the body
// carries weight: it sits deeper and darker with items, light when empty. One small leaf, in the bag's own ink, is the plant touch. The
// cart shape she chose («أيقونة السلة») picks the drawing; the motion is the same for the three. See bag.ts for the
// event → state → motion → settle map. Inside the checkout the same bag waits, confirms or refuses an order send.
import { View } from "react-native";
import React, { useEffect, useReducer, useRef, useState } from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { bags, dash, familyStroke, tintOpacity } from "./glyphs";
import { bagReducer, initialBag, type BagMotion, type BagShape, type BagState } from "./bag";
import { bagHints } from "./signals";
import { iconAmplitude, iconTiming } from "./tokens";
import { IconFrame, Part, ease, forever, glide, halt, later, linear, sequence, weigh } from "./parts";
import { useEntrance, useIconMotion } from "./runtime";
import { useIconTimers } from "./timers";
import type { BadgeBeat } from "./IconBadge";

import { JasmineIcon } from "../JasmineIcon";

const Drawn = Animated.createAnimatedComponent(Path);
/** What the bag plays now: an add with a flying thumbnail plays when the thumbnail lands. */
export type BagImpact = { seq: number; motion: BagMotion; /** The bag state it plays. */ of?: number };

/** The bag's state from the real cart (count and lines) and the hints of the moment (undo, flight, refusal). */
export function useBag({ count, lines, visit, item = "bag", entrance = "enter" }: {
  count: number; lines: number; visit?: string; item?: string;
  /** What arriving plays: the bag's entrance, or (in the cart screen, reached by pressing the bag) the bag opening. */
  entrance?: "enter" | "open";
}) {
  const [state, dispatch] = useReducer(bagReducer, undefined, () => initialBag(count, lines));
  const timers = useIconTimers();
  const [impact, setImpact] = useState<BagImpact>({ seq: 0, motion: "none", of: 0 });

  const waiting = useRef<(() => void) | null>(null);
  useEffect(() => { dispatch({ type: "observe", count, lines, at: Date.now() }); }, [count, lines]);
  useEffect(() => bagHints.on((hint) => {
    if (hint.type === "landed") { waiting.current?.(); return; }
    dispatch({ type: hint.type, at: hint.at });
  }), []);
  useEntrance(visit, item, () => dispatch({ type: entrance, at: Date.now() }));
  useEffect(() => {
    if (!state.seq) return;
    timers.clear();
    waiting.current = null;
    let played = false;
    const go = () => {
      if (played) return;
      played = true;
      waiting.current = null;
      setImpact((current) => ({ seq: current.seq + 1, motion: state.motion, of: state.seq }));
    };
    if (state.motion === "add" && state.flight) {
      // Received on landing (CartFly reports it), or after a fallback if the flight never reports back.
      waiting.current = go;
      timers.after(iconTiming.landingFallback, go);
    } else go();
  }, [state.seq, state.motion, state.flight, timers]);
  // While a thumbnail is flying, the badge keeps the count it had: the number changes when the product lands (at most
  // landingFallback later). The button's label always reads the real count.
  const badge = state.motion === "add" && state.flight && impact.of !== state.seq ? state.before : state.count;
  return { state, impact, badge, open: () => dispatch({ type: "open", at: Date.now() }) };
}

/** The badge's beat on impact: a pulse for something received, a tick for something taken away. */
export function bagBeat(impact: BagImpact): BadgeBeat | undefined {
  if (!impact.seq) return undefined;
  if (impact.motion === "add" || impact.motion === "increase" || impact.motion === "undo") return { kind: "pulse", seq: impact.seq, delay: impact.motion === "add" ? 60 : 0 };
  if (impact.motion === "decrease" || impact.motion === "remove") return { kind: "tick", seq: impact.seq };
  return undefined;
}

export type OrderSend = "sending" | "sent" | "failed";

export function BagGlyph({ jewel, state, impact, shape = "bag", size = 20, color, accent, pressed = false, delay = 0, order, testID }: {
  state: Pick<BagState, "count">;
  impact?: BagImpact;
  shape?: BagShape;
  size?: number;
  color: string;
  /** The check's colour (the success token; on a filled button, the button's ink). */
  accent?: string;
  pressed?: boolean;
  delay?: number;
  /** In the checkout: waiting for the server, the order created, or the send failed. */
  order?: OrderSend;
  jewel?: number;
  testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const timers = useIconTimers();
  const drawing = bags[shape];
  const unit = size / 24;
  const full = state.count > 0 || order === "sent";
  const lift = useSharedValue(0);
  const tilt = useSharedValue(0);
  /** Squash about the bottom edge (1 = landed: wider and lower by 6–8 %), the read of "something fell in". */
  const squash = useSharedValue(0);
  const shake = useSharedValue(0);
  const handle = useSharedValue(0);
  const opening = useSharedValue(1);
  const weight = useSharedValue(full ? 1 : 0);
  const check = useSharedValue(order === "sent" ? 1 : 0);
  const travel = useSharedValue(0);
  const busy = useSharedValue(order === "sending" ? 1 : 0);
  const alarm = useSharedValue(0);

  const settle = () => {
    timers.clear();
    halt(lift, tilt, squash, shake, handle, opening, alarm);
    lift.set(0); tilt.set(0); squash.set(0); shake.set(0); handle.set(0); opening.set(1); alarm.set(0);
  };
  const play = (motion: BagMotion) => {
    halt(lift, tilt, squash, shake, handle, opening, alarm);
    tilt.set(0); squash.set(0); shake.set(0); alarm.set(0);
    if (reduced) {
      // No flight, no tilt, no swing: the posture and the count change in place; a refusal shows a still warning.
      lift.set(0); handle.set(0); opening.set(1);
      weight.set(full ? 1 : 0);
      if (motion === "reject") { alarm.set(1); timers.after(iconTiming.problem, () => alarm.set(0)); }
      return;
    }
    // Handle swing: 100 + 110 + 170 = 380 ms (after its lag), so a whole add settles within 450 ms of the landing.
    const swing = (a: number, wait = 0) => handle.set(later(wait, sequence(glide(-a, 100), glide(a * 0.5, 110), ease(0, 170))));
    // Landed: squash 90 ms, stretch 120 ms, settle 160 ms (compressed from the useAnimations bag rig).
    const land = (depth = 1) => squash.set(sequence(ease(depth, 90), glide(-0.35 * depth, 120), ease(0, 160)));
    switch (motion) {
      case "enterEmpty":
        // ≤ 600 ms: lift 180 + settle 300; the handle opens 110 + 150 + 120 after its lag.
        lift.set(later(delay, sequence(ease(-2.4, 180), weigh(0))));
        opening.set(later(delay + iconTiming.lag, sequence(ease(0.62, 110), ease(1.06, 150), ease(1, 120))));
        weight.set(ease(0, 200));
        break;
      case "enterFull":
        // ≤ 600 ms: a small rise, the drop of the weight (140 + 140), the settle (300).
        lift.set(later(delay, sequence(ease(-1.2, 140), ease(iconAmplitude.bagDrop, 140), weigh(0))));
        swing(8, delay + iconTiming.lag);
        weight.set(later(delay, ease(1, 220)));
        break;
      case "add":
        land(1);
        lift.set(sequence(ease(1.2, 90), weigh(0)));
        swing(iconAmplitude.handleSwing, iconTiming.lag);
        weight.set(ease(1, 200));
        break;
      case "undo":
        land(0.6);
        swing(6, iconTiming.lag);
        weight.set(ease(1, 200));
        break;
      case "increase":
        land(0.45);
        break;
      case "decrease":
        lift.set(sequence(ease(-1.1, 120), weigh(0)));
        break;
      case "remove":
        lift.set(sequence(ease(-iconAmplitude.bagLift * 1.4, 150), weigh(0)));
        swing(5, iconTiming.lag);
        break;
      case "emptied":
        lift.set(sequence(ease(-2, 170), weigh(0)));
        opening.set(later(iconTiming.lag, sequence(ease(1.06, 140), ease(1, 160))));
        weight.set(ease(0, 260));
        break;
      case "reject":
        // A small decaying objection, starting toward the reading start; no success, no weight change.
        shake.set(sequence(glide(1.6, 70), glide(-1.6, 80), glide(0.9, 70), ease(0, 90)));
        alarm.set(sequence(ease(1, 100), later(520, ease(0, 240))));
        break;
      case "open":
        handle.set(sequence(ease(-iconAmplitude.handleOpen, 110), ease(0, 200)));
        tilt.set(later(iconTiming.lag, sequence(ease(-4, 110), ease(0, 200))));
        break;
      default:
        break;
    }
  };
  const playRef = useRef(play);
  useEffect(() => { playRef.current = play; });
  useEffect(() => { if (impact?.seq) playRef.current(impact.motion); }, [impact?.seq, impact?.motion]);

  // The checkout's order send: a loading path round the bag only while the server is answering; the check only once
  // the order exists; a refusal when it failed.
  useEffect(() => {
    halt(travel, busy, check);
    if (order === "sending") {
      busy.set(reduced ? 1 : ease(1, 160));
      if (!reduced && active) { travel.set(0); travel.set(forever(linear(-drawing.outline, 1100))); }
    } else busy.set(reduced ? 0 : ease(0, 140));
    if (order === "sent") { weight.set(reduced ? 1 : ease(1, 200)); check.set(reduced ? 1 : later(60, ease(1, 320))); }
    else check.set(0);
    if (order === "failed") playRef.current("reject");
  }, [order, reduced, active, drawing.outline, travel, busy, check, weight]);

  useEffect(() => {
    if (impact?.motion === "add" || impact?.motion === "undo" || impact?.motion === "emptied") return;
    weight.set(reduced ? (full ? 1 : 0) : ease(full ? 1 : 0, 220));
  }, [full, reduced, weight, impact?.motion]);

  // Press: the handle tips forward under the finger. The cart opens at once.
  useEffect(() => {
    if (reduced) return;
    handle.set(pressed ? ease(-12, iconTiming.press) : ease(0, iconTiming.release));
  }, [pressed, reduced, handle]);

  useEffect(() => {
    if (active) return;
    settle();
    halt(travel);
    // settle is recreated each render; this only follows the app state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  useEffect(() => () => halt(lift, tilt, squash, shake, handle, opening, weight, check, travel, busy, alarm), [lift, tilt, squash, shake, handle, opening, weight, check, travel, busy, alarm]);

  const body = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() * unit }, { translateY: lift.get() * unit }, { rotate: `${tilt.get()}deg` },
    { scaleX: 1 + 0.06 * squash.get() }, { scaleY: 1 - 0.08 * squash.get() }] }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${handle.get()}deg` }, { scaleY: opening.get() }] }));
  // Two layers only (the handle, and the body with everything drawn on it). The weight and the waiting state are paint
  // opacities of the body; the refusal is a danger outline faded in over it (paint opacity renders the same on the web
  // export and on the phones). On a filled button (accent) the refusal is a warning mark in the button's ink instead.
  const bodyProps = useAnimatedProps(() => ({ fillOpacity: tintOpacity * (1 + weight.get()), strokeOpacity: 1 - 0.55 * busy.get() }));
  const alarmProps = useAnimatedProps(() => ({ strokeOpacity: alarm.get(), fillOpacity: 0.14 * alarm.get() }));
  const leafProps = useAnimatedProps(() => ({ opacity: 1 - check.get() }));
  const checkDash = dash(drawing.checkLength);
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: checkDash.hidden * (1 - check.get()) }));
  const travelProps = useAnimatedProps(() => ({ strokeDashoffset: travel.get(), strokeOpacity: busy.get() }));
  return (
    <IconFrame size={size} testID={testID}>
      <Animated.View style={[{ position: "absolute", width: size, height: size, transformOrigin: "50% 88%" }, body]}>
        {jewel ? <View style={{position:"absolute",width:jewel,height:jewel,top:(size-jewel)/2,left:(size-jewel)/2}}>
          <Animated.View style={[{position:"absolute",top:0,width:jewel,height:jewel*0.31,overflow:"hidden",transformOrigin:"50% 100%"},handleStyle]}>
            <JasmineIcon name={shape==="box"?"package":shape==="basket"?"box":"bag"} size={jewel}/>
          </Animated.View>
          <View style={{position:"absolute",top:jewel*0.30,width:jewel,height:jewel*0.70,overflow:"hidden"}}>
            <JasmineIcon name={shape==="box"?"package":shape==="basket"?"box":"bag"} size={jewel} style={{marginTop:-jewel*0.30}}/>
          </View>
        </View> : <>
        <Part size={size} origin={drawing.origin} style={handleStyle}>
          <Path d={drawing.handle} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round"
            fill={shape === "box" ? color : "none"} fillOpacity={shape === "box" ? tintOpacity : 0} />
        </Part>
        <Part size={size}>
          <Drawn d={drawing.body} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color}
            fillOpacity={tintOpacity * (full ? 2 : 1)} animatedProps={bodyProps} />
          {drawing.details && <Path d={drawing.details} stroke={color} strokeWidth={familyStroke - 0.3} strokeLinecap="round" />}
          {order !== "failed" && <Drawn d={drawing.leaf} fill={color} fillOpacity={tintOpacity} stroke={color} strokeWidth={1} strokeLinejoin="round" opacity={order === "sent" ? 0 : 1} animatedProps={leafProps} />}
          {!accent && <Drawn d={drawing.body} stroke={palette.danger} strokeWidth={familyStroke} strokeLinejoin="round" fill={palette.danger}
            strokeOpacity={0} fillOpacity={0} animatedProps={alarmProps} />}
          {order === "failed" && <>
            <Path d={drawing.warning.bar} stroke={accent ?? palette.danger} strokeWidth={2} strokeLinecap="round" />
            <Circle cx={drawing.warning.dot[0]} cy={drawing.warning.dot[1]} r={1} fill={accent ?? palette.danger} />
          </>}
          <Drawn d={drawing.body} stroke={color} strokeWidth={familyStroke + 0.5} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={`${drawing.outline * 0.28} ${drawing.outline * 0.72}`} strokeDashoffset={0} strokeOpacity={order === "sending" ? 1 : 0} animatedProps={travelProps} />
          <Drawn d={drawing.check} stroke={accent ?? palette.success} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={checkDash.array} strokeDashoffset={order === "sent" ? 0 : checkDash.hidden} animatedProps={checkProps} />
        </Part>
        </>}
      </Animated.View>
    </IconFrame>
  );
}
