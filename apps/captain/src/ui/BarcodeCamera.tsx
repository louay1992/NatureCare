// The phone camera reading product barcodes (expo-camera). The web export uses BarcodeCamera.web.tsx instead, which has
// no camera: the scanner there offers typing the code only, so the browser build carries no camera code.
import React from "react";
import { CameraView, useCameraPermissions, type BarcodeType } from "expo-camera";
import { StyleSheet } from "react-native";

export type CameraAccess = "unknown" | "granted" | "denied" | "blocked" | "unsupported";

/** Product codes printed on packs: retail (EAN/UPC), logistics (ITF-14) and the common 1D codes. QR is left out. */
const TYPES: BarcodeType[] = ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "codabar"];

export const cameraSupported = true;

export function useCameraAccess(): { access: CameraAccess; request: () => Promise<CameraAccess> } {
  const [permission, ask] = useCameraPermissions();
  const read = (p: typeof permission): CameraAccess =>
    !p ? "unknown" : p.granted ? "granted" : p.canAskAgain ? "denied" : "blocked";
  return {
    access: read(permission),
    request: async () => read(await ask()),
  };
}

/** Where a code sits in the preview, in the preview's own points (empty when the camera cannot say). */
export interface CodeBox { x: number; y: number; width: number; height: number }

/** Fills its parent. `paused` stops reading (the preview stays) while a code is being looked up or shown. */
export function BarcodeCamera({ paused, torch, onCode, onError }: {
  paused: boolean;
  torch: boolean;
  onCode: (code: string, box?: CodeBox) => void;
  onError: () => void;
}) {
  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      facing="back"
      enableTorch={torch}
      barcodeScannerSettings={{ barcodeTypes: TYPES }}
      onBarcodeScanned={paused ? undefined : (result) => {
        if (!result?.data) return;
        const b = result.bounds;
        onCode(result.data, b?.origin && b.size ? { x: b.origin.x, y: b.origin.y, width: b.size.width, height: b.size.height } : undefined);
      }}
      onMountError={onError}
    />
  );
}
