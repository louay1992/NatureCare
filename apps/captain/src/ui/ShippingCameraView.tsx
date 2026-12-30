// The camera's own page, black from edge to edge, shared by the phone's camera and the browser's file choice: a round way out, the paper
// inside four corners, the shutter; what stands there when the camera cannot open; and the photo he looks at before he uses it.
import React from "react";
import { Image, Modal, Pressable, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { L, LeafButton, LeafIcon, OnLeafProvider, useLeaf, usePhoneBars } from "@naturecare/ui";
import type { CapturedPhoto } from "./ShippingCamera";

/** Behind a lens nothing has a colour of its own. */
const DARK = "#101513", GLASS = "rgba(255,255,255,0.13)";
const fill = { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 } as const;

export function CameraPage({ children, view, foot, onClose, testID }: {
  /** In the middle: the paper, or why there is none. */ children?: React.ReactNode; /** Under everything: what the lens sees. */ view?: React.ReactNode; foot: React.ReactNode; onClose: () => void; testID?: string;
}) {
  const insets = useSafeAreaInsets(), { width } = useWindowDimensions(), side = width <= 345 ? 16 : 20;
  usePhoneBars("light", "light");
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <OnLeafProvider value>
        <View testID={testID} style={{ flex: 1, backgroundColor: DARK }}>
          {!!view && <View style={fill}>{view}</View>}
          <View pointerEvents="box-none" style={{ flex: 1, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: side, gap: 12 }}>
            <View pointerEvents="box-none" style={{ flexDirection: "row-reverse" }}>
              <Pressable accessibilityRole="button" accessibilityLabel="إغلاق الكاميرا" onPress={onClose} hitSlop={8}
                style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, backgroundColor: GLASS, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
                <LeafIcon name="x" size={20} color="#FFFFFF" />
              </Pressable>
            </View>
            <View pointerEvents="box-none" style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>{children}</View>
            <View style={{ width: "100%", maxWidth: 420, alignSelf: "center", alignItems: "center", gap: 10 }}>{foot}</View>
          </View>
        </View>
      </OnLeafProvider>
    </Modal>
  );
}
export const CameraWords = ({ children, testID, alert }: { children: React.ReactNode; testID?: string; alert?: boolean }) => <L center color="#FFFFFF" testID={testID} accessibilityRole={alert ? "alert" : undefined}>{children}</L>;

/** Four corners round the paper. */
export function Corners() {
  const c = useLeaf(), { width, height } = useWindowDimensions(), color = c.dark ? c.primary : c.lit;
  const corner = (at: object) => <View style={[{ position: "absolute", width: 40, height: 40, borderColor: color }, at]} />;
  return (
    <View pointerEvents="none" style={{ width: Math.min(360, width * 0.86), height: Math.min(460, height * 0.5) }}>
      {corner({ top: 0, right: 0, borderTopWidth: 3.5, borderRightWidth: 3.5, borderTopRightRadius: 22 })}
      {corner({ top: 0, left: 0, borderTopWidth: 3.5, borderLeftWidth: 3.5, borderTopLeftRadius: 22 })}
      {corner({ bottom: 0, right: 0, borderBottomWidth: 3.5, borderRightWidth: 3.5, borderBottomRightRadius: 22 })}
      {corner({ bottom: 0, left: 0, borderBottomWidth: 3.5, borderLeftWidth: 3.5, borderBottomLeftRadius: 22 })}
    </View>
  );
}

/** Why no camera stands here, and the way on. */
export function CameraStopped({ title, detail, button, onPress, onClose, testID }: { title: string; detail: string; button: string; onPress: () => void; onClose: () => void; testID?: string }) {
  return (
    <CameraPage testID={testID} onClose={onClose} foot={<>
      <LeafButton kind="gold" size="large" label={button} onPress={onPress} style={{ alignSelf: "stretch" }} />
      <LeafButton kind="text" ink="#FFFFFF" label="ارجع دون تصوير" onPress={onClose} />
    </>}>
      <View accessible accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: 12, maxWidth: 320 }}>
        <LeafIcon name="camera" size={44} color="#FFFFFF" />
        <L center size={18} weight={700} color="#FFFFFF">{title}</L>
        <L center color="rgba(255,255,255,0.86)">{detail}</L>
      </View>
    </CameraPage>
  );
}

/** The photo he has just taken, whole, and the question before it is used. */
export function ShotReview({ photo, question, onUse, onRetake, onClose, testID }: { photo: CapturedPhoto; question: string; onUse: () => void; onRetake: () => void; onClose: () => void; testID?: string }) {
  return (
    <CameraPage testID={testID} onClose={onClose} foot={<>
      <CameraWords>{question}</CameraWords>
      <LeafButton kind="gold" size="large" icon="check" label="واضحة، استخدمها" onPress={onUse} testID="shipping-receipt-send" style={{ alignSelf: "stretch" }} />
      <LeafButton kind="text" ink="#FFFFFF" label="أعد التصوير" onPress={onRetake} testID="shipping-receipt-retake" />
    </>}>
      <Image source={{ uri: photo.uri }} accessibilityLabel="الصورة الملتقطة" resizeMode="contain" style={{ width: "100%", flex: 1 }} />
    </CameraPage>
  );
}
