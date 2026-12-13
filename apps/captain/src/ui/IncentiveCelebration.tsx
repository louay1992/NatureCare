// «مبروك يا كابتن!»: the one-time celebration of a new incentive tier in the running cycle, in the kit's Celebration window with the
// tier's own medal as its hero. The server decides which tier and for which device (captain_incentive_celebration claims
// it for two minutes; captain_incentive_celebration_seen marks it, and any lower tier still pending, as shown), so the
// window opens once per tier per cycle whatever the number of phones, reopenings or crashes before it showed.
// It is asked for only at a calm moment (domain/incentives.ts `calmMoment`), never over a sheet, a draft or a delivery.
// With no tier to celebrate, the same calm moment asks for «أنقذت طلباً اليوم» (captain_saved_order, owner's option a,
// 13 December 2026): a stalled order he followed up and delivered, shown once on one device, with no extra amount.
// Amounts follow «إخفاء المبالغ»; reduced motion shows the medal at rest; TalkBack hears the title once.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { Celebration, IncentiveMedal, StateGlyph, type MedalTier } from "@naturecare/ui";
import { api } from "../services/api";
import { celebrationText, type IncentiveCelebration, type SavedMoment } from "../domain/incentives";

export function useIncentiveCelebration({ owner, device, calm, haptics }: { owner: string | null; device: string; calm: boolean; haptics: boolean }) {
  const [current, setCurrent] = useState<IncentiveCelebration | null>(null);
  const [saved, setSaved] = useState<SavedMoment | null>(null);
  const [visible, setVisible] = useState(false);
  const asking = useRef(false);
  const lastAsk = useRef(0);
  /** Asked again on each calm moment, at most once a minute (and at once after a delivery: `ask(true)`). */
  const ask = useCallback(async (force = false) => {
    if (!owner || asking.current || current || saved) return;
    if (!force && Date.now() - lastAsk.current < 60_000) return;
    asking.current = true; lastAsk.current = Date.now();
    try {
      const c = await api.incentiveCelebration(device);
      if (c) { setCurrent(c); setVisible(true); return; }
      const m = await api.savedOrder(device);
      if (m) { setSaved(m); setVisible(true); }
    } catch { /* a celebration never blocks work: the next calm moment asks again */ }
    finally { asking.current = false; }
  }, [owner, device, current, saved]);
  useEffect(() => { if (calm) queueMicrotask(() => void ask()); }, [calm, ask]);
  // Back from the background (the tier may have been reached meanwhile): asked at once, at the first calm moment.
  const calmNow = useRef(calm);
  useEffect(() => { calmNow.current = calm; }, [calm]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => { if (next === "active" && calmNow.current) void ask(true); });
    return () => sub.remove();
  }, [ask]);
  useEffect(() => { queueMicrotask(() => { setCurrent(null); setSaved(null); setVisible(false); }); }, [owner]);
  const shown = useCallback(() => {
    if (!current && !saved) return;
    if (haptics && Platform.OS !== "web") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    // Marked as soon as it shows: a crash after this never shows it again, on this phone or another.
    if (current) void api.incentiveCelebrationSeen(current.cycle_id, current.tier.key, device).catch(() => {});
    else void api.savedOrderSeen(device).catch(() => {});
  }, [current, saved, device, haptics]);
  return { current, saved, visible, ask, shown, close: () => setVisible(false), hidden: () => { setCurrent(null); setSaved(null); } };
}

export function IncentiveCelebrationWindow({ celebration, visible, hiddenAmounts, onShown, onClose, onHidden, onOpen }: {
  celebration: IncentiveCelebration;
  visible: boolean;
  hiddenAmounts: boolean;
  onShown: () => void;
  onClose: () => void;
  onHidden: () => void;
  /** «شوف حافزك ومتابعاتك»: opens «حوافز التوصيل». */
  onOpen: () => void;
}) {
  const text = celebrationText(celebration, hiddenAmounts);
  return (
    <Celebration
      testID="incentive-celebration"
      visible={visible}
      eyebrow={text.eyebrow}
      title={text.title}
      body={text.body}
      note={text.note}
      label={text.label}
      art={({ entered }) => <IncentiveMedal tier={celebration.tier.key as MedalTier} size={112} play={entered} />}
      primary={{ label: "شوف حافزك ومتابعاتك", onPress: () => { onClose(); onOpen(); }, testID: "incentive-celebration-open" }}
      secondary={{ label: "متابعة الجولة", onPress: onClose, testID: "incentive-celebration-continue" }}
      onClose={onClose}
      onShown={onShown}
      onHidden={onHidden}
      closeLabel="إغلاق التهنئة"
    />
  );
}

/** «أنقذت طلباً اليوم»: the same calm window, with the kit's drawn check as its hero instead of a medal. */
export function SavedOrderWindow({ moment, visible, onShown, onClose, onHidden, onOpen }: {
  moment: SavedMoment;
  visible: boolean;
  onShown: () => void;
  onClose: () => void;
  onHidden: () => void;
  /** «شوف حافزك ومتابعاتك»: opens «حوافز التوصيل». */
  onOpen: () => void;
}) {
  return (
    <Celebration
      testID="saved-order-celebration"
      visible={visible}
      eyebrow="طلب أنقذته"
      title={moment.title}
      body={moment.body}
      note={moment.cycle_count > moment.count ? `مجموع ما أنقذته في هذه الدورة: ${moment.cycle_count}.` : undefined}
      label={moment.title}
      art={({ entered }) => <StateGlyph meaning="done" size={96} play={entered} />}
      primary={{ label: "شوف حافزك ومتابعاتك", onPress: () => { onClose(); onOpen(); }, testID: "saved-order-open" }}
      secondary={{ label: "متابعة الجولة", onPress: onClose, testID: "saved-order-continue" }}
      onClose={onClose}
      onShown={onShown}
      onHidden={onHidden}
      closeLabel="إغلاق"
    />
  );
}
