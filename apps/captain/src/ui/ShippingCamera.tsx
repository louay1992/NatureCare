// The camera that photographs the shipping notice (expo-camera CameraView + takePictureAsync). JS-only: expo-camera is
// already installed and configured. The web build uses ShippingCamera.web.tsx (a file input), so it carries no camera code.
import React, { useRef, useState } from "react";
import { Animated, Linking, Pressable, View, useWindowDimensions } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import { Icon, Text, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { PillButton, native, useStill } from "./ShippingKit";
import { NatureLogoLoader } from "./ShippingMotion";
import { receiptFileName } from "../domain/shipping-flow";

export type CapturedPhoto = { uri: string; name: string; mimeType: string; size: number; file?: File };
export type ShippingCameraProps = {
  orderNo: number; kind: "handoff" | "updated"; onPhoto: (photo: CapturedPhoto) => void; onCancel: () => void; testID?: string;
  /** What is photographed (default «إشعار الشحن»), the framing hint and the file name: other flows (a payment receipt)
   *  reuse the same camera with their own words. */
  subject?: string; hint?: string; fileName?: (mime: "image/jpeg" | "image/png") => string;
};

/** Live camera with a shutter, a framing guide and a permission card (ask, or open the settings when blocked). */
export function ShippingCamera({ orderNo, kind, onPhoto, onCancel, testID = "shipping-camera", subject = "إشعار الشحن", hint, fileName }: ShippingCameraProps) {
  const { colors } = useTheme();
  const still = useStill();
  const { height } = useWindowDimensions();
  const [permission, ask] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const flash = useAnimatedValue(0);
  const box = Math.max(240, Math.min(380, Math.round(height * 0.46)));

  if (!permission) {
    return <View style={{ minHeight: 120, alignItems: "center", justifyContent: "center" }}><NatureLogoLoader variant="fetch" size={40} label="جارٍ تجهيز الكاميرا" /></View>;
  }
  if (!permission.granted) {
    const blocked = !permission.canAskAgain;
    return (
      <View testID={`${testID}-permission`} accessibilityLiveRegion="polite" style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.soft }}>
        <Text style={{ fontWeight: "700" }}>نحتاج الكاميرا لتصوير {subject}</Text>
        <Text style={{ fontSize: 14, color: colors.muted }}>{blocked ? "الإذن مرفوض من إعدادات الجهاز. افتح الإعدادات وفعّل الكاميرا لتطبيق NatureCare." : "اسمح بالكاميرا لتصوّر " + subject + " داخل التطبيق. لا نحفظ الصورة في معرض الصور."}</Text>
        <View style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
          <PillButton label={blocked ? "فتح الإعدادات" : "اسمح بالكاميرا"} icon="camera" onPress={() => { if (blocked) void Linking.openSettings().catch(() => {}); else void ask(); }} grow />
          <PillButton label="رجوع" kind="outline" onPress={onCancel} />
        </View>
      </View>
    );
  }

  async function shoot() {
    if (!ref.current || !ready || busy) return;
    setBusy(true); setError("");
    if (!still) Animated.sequence([
      Animated.timing(flash, { toValue: 0.85, duration: 60, useNativeDriver: native }),
      Animated.timing(flash, { toValue: 0, duration: 160, useNativeDriver: native }),
    ]).start();
    try {
      const shot = await ref.current.takePictureAsync({ quality: 0.7, exif: false });
      if (!shot?.uri) throw new Error("no picture");
      const info = await FileSystem.getInfoAsync(shot.uri);
      const size = info.exists && typeof info.size === "number" ? info.size : 0;
      onPhoto({ uri: shot.uri, name: fileName ? fileName("image/jpeg") : receiptFileName(orderNo, kind, "image/jpeg"), mimeType: "image/jpeg", size });
    } catch {
      setError("تعذّر التقاط الصورة. حاول مرة ثانية.");
      setBusy(false);
    }
  }

  return (
    <View testID={testID} style={{ gap: 10 }}>
      <View style={{ height: box, borderRadius: 18, overflow: "hidden", backgroundColor: "#000" }}>
        <CameraView ref={ref} style={{ flex: 1 }} facing="back" onCameraReady={() => setReady(true)} onMountError={() => setError("تعذّر تشغيل الكاميرا على هذا الجهاز.")} />
        {/* framing guide: four corners, the notice goes inside */}
        <View pointerEvents="none" style={{ position: "absolute", top: 18, bottom: 18, left: 18, right: 18, borderWidth: 2, borderColor: "#ffffffaa", borderRadius: 14, borderStyle: "dashed" }} />
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#fff", opacity: flash }} />
        <Pressable accessibilityRole="button" accessibilityLabel="إغلاق الكاميرا" onPress={onCancel} hitSlop={6}
          style={{ position: "absolute", top: 8, right: 8, width: 44, height: 44, borderRadius: 22, backgroundColor: "#00000088", alignItems: "center", justifyContent: "center" }}>
          <Icon name="x" size={20} color="#fff" />
        </Pressable>
        {!ready ? <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" }}><NatureLogoLoader variant="fetch" size={40} label="جارٍ تجهيز الكاميرا" /></View> : null}
      </View>
      <Text style={{ fontSize: 13, textAlign: "center", color: colors.muted }}>{hint ?? "ضع إشعار الشحن كاملاً داخل الإطار، واجعل رقم البوليصة واسم المستلم واضحَين."}</Text>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13, textAlign: "center" }}>{error}</Text> : null}
      <View style={{ alignItems: "center" }}>
        <Pressable testID="shipping-shutter" accessibilityRole="button" accessibilityLabel="التقاط الصورة" accessibilityState={{ disabled: !ready || busy, busy }} disabled={!ready || busy} onPress={() => void shoot()}
          style={({ pressed }) => ({ width: 68, height: 68, borderRadius: 34, borderWidth: 4, borderColor: colors.action, alignItems: "center", justifyContent: "center", opacity: !ready || busy ? 0.5 : 1, transform: [{ scale: pressed && !still ? 0.94 : 1 }] })}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.action }} />
        </Pressable>
      </View>
    </View>
  );
}
