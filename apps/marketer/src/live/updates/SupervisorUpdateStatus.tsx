import React from "react";
import { View } from "react-native";
import { UpdateInfoType, useUpdates } from "expo-updates";
import { ArrowDownToLine, CircleCheck, RefreshCw } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { useReducedMotionSetting } from "../../design/motion";
import { space, radius } from "../../design/tokens";
import { Progress } from "../plus/Progress";
import { rtlRow } from "../storefront/controls";
import { supervisorUpdateStatus } from "./supervisorUpdates";

// Observe the native startup procedure only while Settings is open. Do not fetch twice
// or interrupt the current task to apply a pending bundle.
export function SupervisorUpdateStatus() {
  const snapshot = useUpdates();
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const { phase, text, progress } = supervisorUpdateStatus(snapshot, snapshot.currentlyRunning.isEmergencyLaunch,
    snapshot.downloadedUpdate?.type === UpdateInfoType.ROLLBACK);
  const warning = phase === "error" || phase === "fallback";
  const ready = phase === "ready" || phase === "current";
  return (
    <View style={{ backgroundColor: color.ivory, borderRadius: radius.md, padding: space.md, gap: space.sm }} testID="supervisor-ota-status">
      <View style={[rtlRow, { gap: space.sm }]}>
        <MotionIcon icon={ready ? CircleCheck : phase === "downloading" ? ArrowDownToLine : RefreshCw}
          selected={!reduced && ready} color={warning ? color.warning : color.brand} size={22} aria-hidden />
        <Txt kind="heading" style={{ flex: 1 }}>تحديث الواجهة تلقائياً</Txt>
      </View>
      <ScreenTransition kind="fade" fill={false} key={phase}>
        <Txt kind="small" tone={warning ? "warning" : "soft"} accessibilityLiveRegion="polite">{text}</Txt>
      </ScreenTransition>
      {progress !== undefined && <Progress value={progress} label="تنزيل تحديث الواجهة" instantValue={reduced ? progress : undefined} />}
    </View>
  );
}
