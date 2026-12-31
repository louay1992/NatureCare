// The camera that photographs a paper (expo-camera CameraView + takePictureAsync): the shipping notice, or a payment's receipt with its own
// words. The web build uses ShippingCamera.web.tsx (a file input), so it carries no camera code.
import React, { useRef, useState } from "react";
import { Animated, Linking, Pressable } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import { useAnimatedValue } from "./animation";
import { CameraPage, CameraStopped, CameraWords, Corners, ShotReview } from "./ShippingCameraView";
import { native, useStill } from "./ShippingKit";
import { receiptFileName } from "../domain/shipping-flow";

export type CapturedPhoto = { uri: string; name: string; mimeType: string; size: number; file?: File };
export type ShippingCameraProps = {
  orderNo: number; kind: "handoff" | "updated"; onPhoto: (photo: CapturedPhoto) => void; onCancel: () => void; testID?: string;
  /** What is photographed (default «إشعار الشحن»), the framing hint and the file name: other flows (a payment receipt)
   *  reuse the same camera with their own words. */
  subject?: string; hint?: string; fileName?: (mime: "image/jpeg" | "image/png") => string;
  /** Asked under the photo before it is given to `onPhoto`; without it the photo is given at once (the caller shows it itself). */
  question?: string;
};

export function ShippingCamera({ orderNo, kind, onPhoto, onCancel, testID = "shipping-camera", subject = "إشعار الشحن", hint, fileName, question }: ShippingCameraProps) {
  const still = useStill(), flash = useAnimatedValue(0), ref = useRef<CameraView>(null);
  const [permission, ask] = useCameraPermissions();
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [broken, setBroken] = useState(false), [round, setRound] = useState(0);
  const [shot, setShot] = useState<CapturedPhoto | null>(null);

  if (!permission) return <CameraPage testID={testID} onClose={onCancel} foot={null}><CameraWords>جارٍ تجهيز الكاميرا</CameraWords></CameraPage>;
  if (!permission.granted) {
    const blocked = !permission.canAskAgain;
    return <CameraStopped testID={`${testID}-permission`} onClose={onCancel} title={blocked ? "الكاميرا مرفوضة من إعدادات الهاتف" : `نحتاج الكاميرا لتصوير ${subject}`}
      detail={blocked ? "افتح إعدادات الهاتف وفعّل الكاميرا لتطبيق NatureCare، ثم ارجع إلى هنا." : "تُصوَّر داخل التطبيق، ولا تُحفظ في معرض صورك."}
      button={blocked ? "افتح إعدادات الهاتف" : "اسمح بالكاميرا"} onPress={() => { if (blocked) void Linking.openSettings().catch(() => {}); else void ask(); }} />;
  }
  if (broken) return <CameraStopped testID={`${testID}-broken`} onClose={onCancel} title="تعذّر تشغيل الكاميرا" detail="ربما يستخدمها تطبيق آخر. أغلقه ثم أعد المحاولة." button="أعد المحاولة"
    onPress={() => { setBroken(false); setReady(false); setRound((n) => n + 1); }} />;
  if (shot) return <ShotReview testID={`${testID}-shot`} photo={shot} question={question ?? ""} onClose={onCancel} onRetake={() => { setShot(null); setReady(false); setBusy(false); }} onUse={() => onPhoto(shot)} />;

  async function shoot() {
    if (!ref.current || !ready || busy) return;
    setBusy(true); setError("");
    if (!still) Animated.sequence([
      Animated.timing(flash, { toValue: 0.85, duration: 60, useNativeDriver: native }),
      Animated.timing(flash, { toValue: 0, duration: 160, useNativeDriver: native }),
    ]).start();
    try {
      const taken = await ref.current.takePictureAsync({ quality: 0.7, exif: false });
      if (!taken?.uri) throw new Error("no picture");
      const info = await FileSystem.getInfoAsync(taken.uri);
      const size = info.exists && typeof info.size === "number" ? info.size : 0;
      const photo = { uri: taken.uri, name: fileName ? fileName("image/jpeg") : receiptFileName(orderNo, kind, "image/jpeg"), mimeType: "image/jpeg", size };
      if (question) setShot(photo); else onPhoto(photo);
    } catch {
      setError("تعذّر التقاط الصورة. حاول مرة ثانية.");
      setBusy(false);
    }
  }

  return (
    <CameraPage testID={testID} onClose={onCancel}
      view={<>
        <CameraView key={round} ref={ref} style={{ flex: 1 }} facing="back" onCameraReady={() => setReady(true)} onMountError={() => setBroken(true)} />
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#fff", opacity: flash }} />
      </>}
      foot={<>
        <CameraWords alert={!!error}>{error || (ready ? hint ?? "ضع الوصل كله داخل الإطار، ورقم البوليصة ظاهر." : "جارٍ تجهيز الكاميرا")}</CameraWords>
        <Pressable testID="shipping-shutter" accessibilityRole="button" accessibilityLabel="التقاط الصورة" accessibilityState={{ disabled: !ready || busy, busy }} disabled={!ready || busy} onPress={() => void shoot()}
          style={({ pressed }) => ({ width: 78, height: 78, borderRadius: 39, borderWidth: 5, borderColor: "rgba(255,255,255,0.45)", backgroundColor: "#FFFFFF", marginTop: 4, opacity: !ready || busy ? 0.5 : 1, transform: [{ scale: pressed && !still ? 0.94 : 1 }] })} />
      </>}>
      <Corners />
    </CameraPage>
  );
}
