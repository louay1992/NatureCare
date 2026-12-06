// The browser build has no live camera: the officer picks or takes the notice photo with a file input (phones open their
// camera for it). Same exports as ShippingCamera.tsx, which Metro uses on Android and iOS.
import React, { useState } from "react";
import { View } from "react-native";
import { Text, useTheme } from "./primitives";
import { PillButton } from "./ShippingKit";
import { receiptFileName } from "../domain/shipping-flow";
import type { CapturedPhoto, ShippingCameraProps } from "./ShippingCamera";

export type { CapturedPhoto, ShippingCameraProps };

export function ShippingCamera({ orderNo, kind, onPhoto, onCancel, testID = "shipping-camera", subject = "إشعار الشحن", fileName }: ShippingCameraProps) {
  const { colors } = useTheme();
  const [error, setError] = useState("");
  function pick() {
    setError("");
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png";
    input.setAttribute("capture", "environment");
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
      onPhoto({ uri: URL.createObjectURL(file), file, name: fileName ? fileName(mimeType) : receiptFileName(orderNo, kind, mimeType), mimeType, size: file.size });
    };
    input.click();
  }
  return (
    <View testID={testID} style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.soft }}>
      <Text style={{ fontWeight: "700" }}>اختر صورة {subject}</Text>
      <Text style={{ fontSize: 14, color: colors.muted }}>في المتصفح تُختار الصورة من الجهاز أو تُلتقط بكاميرا الهاتف. الصيغ المقبولة: JPEG أو PNG حتى 10MB.</Text>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{error}</Text> : null}
      <View style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
        <PillButton label="اختر الصورة" icon="camera" kind="outline" onPress={pick} grow />
        <PillButton label="رجوع" kind="outline" onPress={onCancel} />
      </View>
    </View>
  );
}
