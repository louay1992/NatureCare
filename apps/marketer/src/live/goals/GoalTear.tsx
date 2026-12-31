import { ToastLayer } from "@naturecare/ui";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useJasmine } from "../../design/Theme";
import { Button, Txt } from "../../design/kit";
import { useReducedMotionSetting } from "../../design/motion";
import { useSoundEnabled } from "../../sound/SoundProvider";
import { useStableCallback } from "../stable";
import { useWebBack } from "../web/history";
import type { Init, PrizeCopy, PrizeHandlers } from "./tear/protocol";

// React.lazy retains rejected imports. Each opening and retry owns its own attempt.
const createSurface = () => React.lazy(() => import("./tear/GoalSurface"));
class SceneBoundary extends React.Component<{ children: React.ReactNode; failed: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.failed();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
export function GoalTear(props: PrizeCopy & PrizeHandlers) {
  const theme = useJasmine() ? "jasmine" : "original";
  const reduce = useReducedMotionSetting(),
    sound = useSoundEnabled();
  const [initial] = useState<Init>(() => ({
    type: "init",
    theme,
    sound,
    reduce,
    title: props.title,
    progress: props.progress,
    label: props.label,
    value: props.value,
    validity: props.validity,
    received: props.received,
    actionLabel: props.actionLabel,
    kind: props.kind ?? "credit",
  }));
  const current = useStableCallback(() => props);
  const close = useStableCallback(() => {
    if (!props.busy) props.onClose();
  });
  useWebBack(true, close);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [Surface, setSurface] = useState(createSurface);
  const retry = () => {
    if (props.busy) return;
    setSurface(createSurface);
    setStatus("loading");
  };
  const ready = useCallback(() => setStatus("ready"), []);
  const failed = useCallback(() => setStatus("failed"), []);
  useEffect(() => {
    if (status !== "loading") return;
    const timer = setTimeout(failed, 15000);
    return () => clearTimeout(timer);
  }, [status, failed]);
  // Never leave an unmasked canvas visible if the wallet locks mid-session.
  const changed = props.value !== initial.value || props.title !== initial.title;
  const closing = useRef(false);
  useEffect(() => {
    if (changed && !props.busy && !closing.current) {
      closing.current = true;
      close();
    }
  }, [changed, props.busy, close]);
  return (
    <Modal visible transparent statusBarTranslucent animationType={reduce ? "none" : "fade"} onRequestClose={close}>
      <SafeAreaView style={styles.page} accessibilityViewIsModal testID="goal-prize-paper">
        {status === "failed" || changed ? (
          <View style={styles.wait}>
            <Txt tone="onHero" accessibilityRole="alert">
              تعذّر عرض الجائزة. راجعي حالتها في «أهدافي».
            </Txt>
            {!changed && <Button title="إعادة المحاولة" onPress={retry} disabled={props.busy} />}
            <Button title="العودة إلى أهدافي" onPress={close} disabled={props.busy} />
          </View>
        ) : (
          <SceneBoundary failed={failed}>
            <React.Suspense fallback={null}>
              <Surface initial={initial} current={current} ready={ready} failed={failed} />
            </React.Suspense>
            {status === "loading" && (
              <View style={styles.wait}>
                <ActivityIndicator color="#ffe3a6" accessibilityLabel="فتح القسيمة" />
                <Button title="لاحقاً" onPress={close} />
              </View>
            )}
          </SceneBoundary>
        )}
      </SafeAreaView>
      <ToastLayer />
    </Modal>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#092f23" },
  wait: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
    padding: 24,
    backgroundColor: "#092f23",
  },
});
