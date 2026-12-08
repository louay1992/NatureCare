// «مبروك يا كابتن!»: the one-time celebration of a new incentive tier this month, in the kit's Celebration window with the
// tier's own medal as its hero. The server decides which tier and for which device (captain_incentive_celebration claims
// it for two minutes; captain_incentive_celebration_seen marks it, and any lower tier still pending, as shown), so the
// window opens once per tier per month whatever the number of phones, reopenings or crashes before it showed.
// It is asked for only at a calm moment (domain/incentives.ts `calmMoment`), never over a sheet, a draft or a delivery.
// Amounts follow «إخفاء المبالغ»; reduced motion shows the medal at rest; TalkBack hears the title once.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { Celebration, IncentiveMedal, type MedalTier } from "@naturecare/ui";
import { api } from "../services/api";
import { celebrationText, type IncentiveCelebration } from "../domain/incentives";

export function useIncentiveCelebration({ owner, device, calm, haptics }: { owner: string | null; device: string; calm: boolean; haptics: boolean }) {
  const [current, setCurrent] = useState<IncentiveCelebration | null>(null);
  const [visible, setVisible] = useState(false);
  const asking = useRef(false);
  const lastAsk = useRef(0);
  /** Asked again on each calm moment, at most once a minute (and at once after a delivery: `ask(true)`). */
  const ask = useCallback(async (force = false) => {
    if (!owner || asking.current || current) return;
    if (!force && Date.now() - lastAsk.current < 60_000) return;
    asking.current = true; lastAsk.current = Date.now();
    try {
      const c = await api.incentiveCelebration(device);
      if (c) { setCurrent(c); setVisible(true); }
    } catch { /* a celebration never blocks work: the next calm moment asks again */ }
    finally { asking.current = false; }
  }, [owner, device, current]);
  useEffect(() => { if (calm) queueMicrotask(() => void ask()); }, [calm, ask]);
  // Back from the background (the tier may have been reached meanwhile): asked at once, at the first calm moment.
  const calmNow = useRef(calm);
  useEffect(() => { calmNow.current = calm; }, [calm]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => { if (next === "active" && calmNow.current) void ask(true); });
    return () => sub.remove();
  }, [ask]);
  useEffect(() => { queueMicrotask(() => { setCurrent(null); setVisible(false); }); }, [owner]);
  const shown = useCallback(() => {
    if (!current) return;
    if (haptics && Platform.OS !== "web") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    // Marked as soon as it shows: a crash after this never shows it again, on this phone or another.
    void api.incentiveCelebrationSeen(current.month, current.tier.key, device).catch(() => {});
  }, [current, device, haptics]);
  return { current, visible, ask, shown, close: () => setVisible(false), hidden: () => setCurrent(null) };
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
