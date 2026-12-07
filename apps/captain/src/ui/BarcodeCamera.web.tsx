// The browser build has no camera scanner: the scanner sheet offers typing the code printed under the barcode.
// Same exports as BarcodeCamera.tsx, which Metro uses on Android and iOS.
export type CameraAccess = "unknown" | "granted" | "denied" | "blocked" | "unsupported";

export const cameraSupported = false;

export function useCameraAccess(): { access: CameraAccess; request: () => Promise<CameraAccess> } {
  return { access: "unsupported", request: async () => "unsupported" };
}

export interface CodeBox { x: number; y: number; width: number; height: number }

export function BarcodeCamera(_: { paused: boolean; torch: boolean; onCode: (code: string, box?: CodeBox) => void; onError: () => void }) {
  return null;
}
