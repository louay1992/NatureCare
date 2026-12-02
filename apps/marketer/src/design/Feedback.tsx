import React, { createContext, useCallback, useContext } from "react";
import * as Haptics from "expo-haptics";

const Feedback = createContext(true);
export function FeedbackProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  return <Feedback.Provider value={enabled}>{children}</Feedback.Provider>;
}
export function useFeedback() {
  const enabled = useContext(Feedback);
  return useCallback(() => {
    if (enabled) void Haptics.selectionAsync().catch(() => {});
  }, [enabled]);
}
/** A heavier tap for a commit (a rope pulled past its catch, a sheet opening), still governed by the haptics preference. */
export function useImpact() {
  const enabled = useContext(Feedback);
  return useCallback((strong = false) => {
    if (enabled) void Haptics.impactAsync(strong ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [enabled]);
}
/** The outcome of a commit (a redemption saved or refused), paired with its visible message; governed by the preference. */
export function useNotify() {
  const enabled = useContext(Feedback);
  return useCallback((ok: boolean) => {
    if (enabled) void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
  }, [enabled]);
}
/** A success notification for a rare milestone (a new club tier), still governed by the haptics preference. */
export function useSuccessHaptic() {
  const enabled = useContext(Feedback);
  return useCallback(() => {
    if (enabled) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [enabled]);
}
