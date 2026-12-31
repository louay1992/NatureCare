import React, { useCallback } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import type { HapticHandler } from "@naturecare/ui";
import { UiContext } from "./primitives";

const native = Platform.OS !== "web";
/** The kit's touches as the phone's: a tick for a step, a knock for a result. */
export function usePackHaptic(): HapticHandler {
  const { prefs } = React.useContext(UiContext);
  return useCallback((kind) => {
    if (!prefs.haptics || !native) return;
    if (kind === "success") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    else if (kind === "error" || kind === "warning") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    else void Haptics.selectionAsync().catch(() => {});
  }, [prefs.haptics]);
}
