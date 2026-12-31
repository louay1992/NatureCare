// The ring of a fast order while the app is open: the offer stands on whatever page he is, and the phone goes on ringing until he answers.
// A page that already shows the offer with its own buttons keeps the card away; the sound stays.
import React, { useEffect, useEffectEvent, useMemo, useState } from "react";
import { Image } from "react-native";
import { RingCard, type RingCardOffer } from "@naturecare/ui/src/RingCard";
import { usePackHaptic } from "./usePackHaptic";
import { UiContext, useKeyboardHold } from "./primitives";
import { cardActions, ended, lineTone, onItsWay, shrinks, spoken, timed, timeLeft, words, type RingAct } from "../domain/ring";
import { ring, useRing, useRingShown, type RingOn } from "../services/ring";

/** The offer that waits, or null while there is none. */
export function useRingOffer(): RingOn | null {
  const now = useRing();
  return now && "key" in now ? now : null;
}

export function RingLayer({ edge: usual, inset, top, aside, onOpen, onEnd }: {
  edge: "top" | "bottom"; inset: number;
  /** Under the status bar: its place while he types. */
  top: number;
  /** He is with a customer: a new offer stands small, and does not cover the page of the customer's payment. */
  aside: boolean;
  /** `his`: he has accepted it, so the page of the order opens and not the offer. */
  onOpen: (order: string, his: boolean) => void;
  /** It ended, here or anywhere else. */
  onEnd: (order: string, his: boolean) => void;
}) {
  const { prefs } = React.useContext(UiContext);
  const haptic = usePackHaptic();
  const r = useRingOffer();
  const shown = useRingShown(r?.order);
  const typing = useKeyboardHold();
  const edge = typing ? "top" : usual;
  // It becomes small by itself once its minute of ringing is over, and stands whole again when there is something to read.
  const [size, setSize] = useState({ key: "", stage: "", small: false });
  if (r && (size.key !== r.key || size.stage !== r.stage))
    setSize({ key: r.key, stage: r.stage, small: size.key !== r.key ? aside : r.stage === "waits" ? !r.ask : r.stage === "rings" && size.small });
  const small = size.small && !!r && shrinks(r);

  useEffect(() => ring.mount(), []);
  const say = useEffectEvent((order: string, his: boolean) => onEnd(order, his));
  const over = r && !r.trial && ended(r) ? r.key : "", order = r?.order || "", his = r?.stage === "taken";
  useEffect(() => { if (over) say(order, his); }, [over, order, his]);

  const offer = useMemo<RingCardOffer | null>(() => {
    if (!r || (shown && !ended(r))) return null;
    const act: Record<RingAct, () => void> = {
      accept: () => ring.answer(r.key, "accept"), decline: () => ring.answer(r.key, "decline"),
      ask: () => ring.ask(r.key, "decline"), keep: () => ring.ask(r.key, null), check: () => ring.check(r.key),
      open: () => { ring.dismiss(r.key); onOpen(r.order, true); }, later: () => ring.dismiss(r.key),
    };
    const says = words(r, prefs.hideBalance);
    return { id: r.key, step: `${r.key} ${r.stage} ${r.ask} ${r.stage === "unknown" ? says.text : ""}`, ...says, time: timed(r) ? { end: r.end, span: r.span } : undefined,
      sending: onItsWay(r),
      actions: cardActions(r).map((a) => ({ id: a.does, label: a.label, main: a.main, onPress: act[a.does] })) };
  }, [r, shown, prefs.hideBalance, onOpen]);
  const area = r?.area ? ` في ${r.area}` : "";
  return (
    <RingCard offer={offer} edge={edge} inset={typing ? top : inset} small={small} onHaptic={haptic} name="كابتن NatureCare"
      mark={<Image source={require("../../assets/captain-192.png")} style={{ width: 24, height: 24, borderRadius: 7 }} accessibilityIgnoresInvertColors />}
      onSmall={r && shrinks(r) ? () => setSize((was) => ({ ...was, small: true })) : null} onGrow={() => setSize((was) => ({ ...was, small: false }))}
      onOpen={r && !r.trial && !r.ask && shrinks(r) ? () => onOpen(r.order, false) : undefined}
      onAway={r && ended(r) ? () => ring.dismiss(r.key) : undefined}
      labels={{ small: "صغّر البطاقة، ويبقى الهاتف يرن", grow: r?.trial ? "تجربة الرنين" : "طلب سريع", pill: r?.trial ? "تجربة الرنين. اعرضها" : `طلب سريع${area} ينتظر جوابك. اعرضه`,
        open: "افتح الطلب واقرأه أولاً", away: "اضغط للإخفاء", left: (ms) => `بقي ${spoken(ms)} لتجيب` }}
      clock={timeLeft} tone={lineTone} />
  );
}
