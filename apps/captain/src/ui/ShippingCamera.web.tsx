// The browser build has no live camera: the officer picks or takes the photo with a file input (phones open their
// camera for it). Same exports as ShippingCamera.tsx, which Metro uses on Android and iOS.
import React, { useState } from "react";
import { L, LeafButton, LeafIcon } from "@naturecare/ui";
import { View } from "react-native";
import { CameraPage, CameraWords, ShotReview } from "./ShippingCameraView";
import { receiptFileName } from "../domain/shipping-flow";
import type { CapturedPhoto, ShippingCameraProps } from "./ShippingCamera";

export type { CapturedPhoto, ShippingCameraProps };

export function ShippingCamera({ orderNo, kind, onPhoto, onCancel, testID = "shipping-camera", subject = "إشعار الشحن", fileName, question }: ShippingCameraProps) {
  const [shot, setShot] = useState<CapturedPhoto | null>(null);
  function pick() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png";
    input.setAttribute("capture", "environment");
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
      const photo = { uri: URL.createObjectURL(file), file, name: fileName ? fileName(mimeType) : receiptFileName(orderNo, kind, mimeType), mimeType, size: file.size };
      if (question) setShot(photo); else onPhoto(photo);
    };
    input.click();
  }
  if (shot) return <ShotReview testID={`${testID}-shot`} photo={shot} question={question ?? ""} onClose={onCancel} onRetake={() => setShot(null)} onUse={() => onPhoto(shot)} />;
  return (
    <CameraPage testID={testID} onClose={onCancel} foot={<>
      <CameraWords>JPEG أو PNG، حتى 10MB.</CameraWords>
      <LeafButton kind="gold" size="large" icon="camera" label="اختر الصورة" onPress={pick} style={{ alignSelf: "stretch" }} />
      <LeafButton kind="text" ink="#FFFFFF" label="ارجع دون تصوير" name="رجوع" onPress={onCancel} />
    </>}>
      <View style={{ alignItems: "center", gap: 12, maxWidth: 320 }}>
        <LeafIcon name="camera" size={44} color="#FFFFFF" />
        <L center size={18} weight={700} color="#FFFFFF">اختر صورة {subject}</L>
        <L center color="rgba(255,255,255,0.86)">في المتصفح تُختار الصورة من الجهاز، أو تُلتقط بكاميرا الهاتف.</L>
      </View>
    </CameraPage>
  );
}
