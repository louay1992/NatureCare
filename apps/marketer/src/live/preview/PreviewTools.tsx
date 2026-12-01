import React, { useState, useSyncExternalStore } from "react";
import { Alert, Platform, View } from "react-native";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { RefreshCw } from "lucide-react-native";
import { Button, Txt } from "../../design/kit";
import { color, space } from "../../design/tokens";
import { PreviewController } from "./controller";

function Tools() {
  const [controller] = useState(() => new PreviewController({
    enabled: () => Platform.OS !== "web" && Updates.isEnabled,
    check: Updates.checkForUpdateAsync,
    fetch: Updates.fetchUpdateAsync,
    reload: Updates.reloadAsync,
  }));
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const busy = ["checking", "downloading", "restarting"].includes(state.phase);
  const revision = Updates.updateId?.slice(0, 8) || process.env.EXPO_PUBLIC_PREVIEW_REVISION?.slice(0, 12) || "تأسيسية";
  function apply() {
    Alert.alert("تطبيق المعاينة", "سيُعاد فتح التطبيق. احفظي أي مسودة أو تعديل قبل المتابعة.", [
      { text: "لاحقاً", style: "cancel" },
      { text: "حفظت عملي، طبّقي المعاينة", onPress: () => { void controller.restart(); } },
    ]);
  }
  return <View style={{ backgroundColor: color.ivory, borderBottomWidth: 1, borderColor: color.lineStrong, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.xs }}>
    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.sm }}>
      <View style={{ flex: 1, minWidth: 140 }}>
        <Txt kind="small">معاينة Uizze 01 · {Constants.expoConfig?.version} · {revision}</Txt>
        <Txt kind="caption" tone="soft" accessibilityLiveRegion="polite">{state.message}</Txt>
      </View>
      <Button small icon={RefreshCw} loading={busy} title={state.phase === "ready" ? "تطبيق المعاينة" : "جلب آخر تعديل"}
        onPress={state.phase === "ready" ? apply : () => { void controller.check(); }} />
    </View>
  </View>;
}
export function PreviewTools() {
  return process.env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" ? <Tools /> : null;
}
