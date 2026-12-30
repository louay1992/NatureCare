// «بلغت الباقة الذهبية»: told once for each new incentive tier in the running cycle, quietly, by the approved design (29 December 2026): a note over
// the page he is on that covers no step of his work, instead of a window that cut the round. It leaves when he answers it, steps aside while he
// is in something of his own, and comes back at the next calm moment. The server decides which tier and for which device
// (captain_incentive_celebration claims it for two minutes; captain_incentive_celebration_seen marks it, and any lower tier still pending, as
// shown), so it is told once per tier per cycle whatever the number of phones, reopenings or crashes before it showed.
// It is asked for only at a calm moment (domain/incentives.ts `calmMoment`), never over a window, a draft or a delivery.
// With no tier to tell, the same calm moment asks for «أنقذت طلباً اليوم» (captain_saved_order, owner's option a,
// 13 December 2026): a stalled order he followed up and delivered, shown once on one device, with no extra amount.
// Amounts follow «إخفاء المبالغ»; reduced motion shows it in its place at once; TalkBack hears its title once.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, Platform, View, useWindowDimensions } from "react-native";
import * as Haptics from "expo-haptics";
import { DayFlower, L, LeafButton, alpha, landRun, leaf, useLeaf, useLetters, useReduceMotion } from "@naturecare/ui";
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
  return { current, saved, visible, calm, ask, shown, close: () => setVisible(false), hidden: () => { setCurrent(null); setSaved(null); } };
}

const native = Platform.OS !== "web";
type NoteProps = {
  visible: boolean; /** Nothing of his own is open: it may stand over the page. */ calm: boolean; /** How far over the foot of the screen. */ inset: number;
  onShown: () => void; onClose: () => void; onHidden: () => void; /** «حوافز التوصيل». */ onOpen: () => void;
};
function MomentNote({ visible, calm, inset, onShown, onClose, onHidden, onOpen, title, body, note, name, openID, closeID }: NoteProps & { title: string; body: string; note?: string; name: string; openID: string; closeID: string }) {
  const c = useLeaf(), reduced = useReduceMotion(), here = visible && calm, [seen] = useState(() => new Animated.Value(0)), told = useRef(false), ends = useRef({ onShown, onHidden });
  // Two buttons do not stand whole beside each other on a narrow phone with large letters.
  const stacked = useWindowDimensions().width / useLetters() < 300;
  useEffect(() => { ends.current = { onShown, onHidden }; });
  useEffect(() => {
    if (here && !told.current) { told.current = true; ends.current.onShown(); AccessibilityInfo.announceForAccessibility?.(title); }
    const land = () => { seen.setValue(here ? 1 : 0); if (!visible) ends.current.onHidden(); }, ms = here ? 260 : 180;
    if (reduced) { land(); return; }
    return landRun(Animated.timing(seen, { toValue: here ? 1 : 0, duration: ms, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: native, isInteraction: false }), land, ms);
  }, [here, visible, reduced, seen, title]);
  return (
    <Animated.View testID={name} pointerEvents={here ? "box-none" : "none"} accessibilityElementsHidden={!here} importantForAccessibility={here ? "auto" : "no-hide-descendants"}
      style={{ position: "absolute", left: 14, right: 14, bottom: inset, alignItems: "center", zIndex: 60, elevation: 24, opacity: seen, transform: [{ translateY: seen.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}>
      <View style={[{ width: "100%", maxWidth: 480, padding: 16, gap: 12, backgroundColor: c.paper, boxShadow: `0px 18px 40px -12px ${alpha(c.shadow, 0.6)}` }, leaf("body")]}>
        <View style={{ flexDirection: "row-reverse", gap: 14, alignItems: "flex-start" }}>
          <View accessible={false} importantForAccessibility="no-hide-descendants"><DayFlower lit={here ? 24 : 0} size={stacked ? 44 : 58} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <L accessibilityRole="header" size={18} weight={700}>{title}</L>
            <L size={14} color={c.muted} style={{ marginTop: 2 }}>{body}</L>
            {!!note && <L size={13} color={c.muted} style={{ marginTop: 4 }}>{note}</L>}
          </View>
        </View>
        <View style={{ flexDirection: stacked ? "column" : "row-reverse", gap: 8 }}>
          <LeafButton testID={openID} kind="second" size="small" icon="star" label="اعرض حوافزك" onPress={() => { onClose(); onOpen(); }} style={stacked ? undefined : { flex: 1 }} />
          <LeafButton testID={closeID} kind="text" size="small" label="متابعة الجولة" onPress={onClose} />
        </View>
      </View>
    </Animated.View>
  );
}

export function IncentiveCelebrationNote({ celebration, hiddenAmounts, ...props }: NoteProps & { celebration: IncentiveCelebration; hiddenAmounts: boolean }) {
  const text = celebrationText(celebration, hiddenAmounts);
  return <MomentNote {...props} name="incentive-celebration" openID="incentive-celebration-open" closeID="incentive-celebration-continue" title={text.title} body={text.body} note={text.note} />;
}

/** «أنقذت طلباً اليوم»: the same quiet note. */
export function SavedOrderNote({ moment, ...props }: NoteProps & { moment: SavedMoment }) {
  return <MomentNote {...props} name="saved-order-celebration" openID="saved-order-open" closeID="saved-order-continue" title={moment.title} body={moment.body} note={moment.cycle_count > moment.count ? `مجموع ما أنقذته في هذه الدورة: ${moment.cycle_count}.` : undefined} />;
}
