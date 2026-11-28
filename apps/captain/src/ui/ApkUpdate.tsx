import { useState } from "react";
import { View } from "react-native";
import type { Release } from "../domain/updates";
import { installerSettings } from "../services/updates";
import type { useUpdates } from "../services/useUpdates";
import { Button, Icon, Text, useTheme } from "./primitives";

export function ApkUpdate({
  release,
  updates,
  busy,
  later,
}: {
  release: Release;
  updates: ReturnType<typeof useUpdates>;
  busy: boolean;
  later?: () => void;
}) {
  const { colors, s } = useTheme();
  const [permissionError, setPermissionError] = useState("");
  const { downloading, installing, progress, isReady, problem } = updates;
  const openInstallerSettings = async () => {
    setPermissionError("");
    try {
      await installerSettings();
    } catch (error) {
      setPermissionError((error as Error).message);
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={s.row}>
        <View
          style={{ padding: 10, borderRadius: 14, backgroundColor: colors.soft }}
        >
          <Icon name="refresh" size={22} />
        </View>
        <Text style={{ fontWeight: "700", flex: 1 }}>
          الإصدار {release.versionName} · {(release.size / 1048576).toFixed(1)} MB
        </Text>
      </View>
      {!!release.notes && <Text>{release.notes}</Text>}
      {downloading && (
        <View style={{ gap: 6 }}>
          <Text accessibilityLiveRegion="polite">
            جارٍ التنزيل والتحقق… {progress}%
          </Text>
          <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: progress }}
            style={{
              height: 5,
              flexDirection: "row-reverse",
              borderRadius: 5,
              backgroundColor: colors.soft,
              overflow: "hidden",
            }}
          >
            <View
              style={{ width: `${progress}%`, backgroundColor: colors.action }}
            />
          </View>
        </View>
      )}
      {isReady && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.green }}>
          تم التحقق من التحديث، جاهز للتثبيت.
        </Text>
      )}
      {!!(problem || permissionError) && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {permissionError || problem}
        </Text>
      )}
      <Button
        label={
          installing
            ? "جارٍ فتح التثبيت…"
            : isReady
              ? "تثبيت التحديث"
              : downloading
                ? "جارٍ التنزيل…"
                : later
                  ? "تحديث الآن"
                  : "تنزيل التحديث"
        }
        disabled={busy || downloading || installing}
        onPress={() => {
          setPermissionError("");
          if (isReady) void updates.install();
          else void updates.download(release);
        }}
      />
      {(!later || isReady || !!problem) && (
        <Button
          label="إذن تثبيت تحديثات التطبيق"
          outline
          onPress={() => void openInstallerSettings()}
        />
      )}
      {later && <Button label="لاحقًا" outline onPress={later} />}
    </View>
  );
}
