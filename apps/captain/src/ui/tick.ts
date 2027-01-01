// One light tick under the finger when something falls into its place, for a captain who keeps haptics on.
import { useContext } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { UiContext } from "./base";

export function useTick() {
  const { prefs } = useContext(UiContext);
  return (kind: "select" | "success" = "select") => {
    if (!prefs.haptics || Platform.OS === "web") return;
    void (kind === "success" ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.selectionAsync()).catch(() => {});
  };
}
