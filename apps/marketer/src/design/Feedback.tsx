import React, { createContext, useCallback, useContext } from "react";
import * as Haptics from "expo-haptics";
import type { HapticHandler, HapticKind } from "@naturecare/ui";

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
/** The shared kit's haptic kinds (pump meter, slide to confirm), played here and governed by the same preference. */
export function useKitHaptics(): HapticHandler {
  const enabled = useContext(Feedback);
  return useCallback((kind: HapticKind) => {
    if (!enabled) return;
    const played = kind === "selection" ? Haptics.selectionAsync()
      : kind === "success" || kind === "warning" || kind === "error" ? Haptics.notificationAsync({
        success: Haptics.NotificationFeedbackType.Success, warning: Haptics.NotificationFeedbackType.Warning, error: Haptics.NotificationFeedbackType.Error }[kind])
        : Haptics.impactAsync({ light: Haptics.ImpactFeedbackStyle.Light, soft: Haptics.ImpactFeedbackStyle.Soft,
          medium: Haptics.ImpactFeedbackStyle.Medium, heavy: Haptics.ImpactFeedbackStyle.Heavy }[kind]);
    void played.catch(() => {});
  }, [enabled]);
}
