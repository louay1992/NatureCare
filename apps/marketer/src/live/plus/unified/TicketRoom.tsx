import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, StyleSheet, View } from "react-native";
import { ToastLayer } from "@naturecare/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Txt } from "../../../design/kit";
import { useAppearance } from "../../../design/Theme";
import * as appearanceOptions from "../../../design/appearance";
import { useReducedMotionSetting } from "../../../design/motion";
import { useSoundEnabled } from "../../../sound/SoundProvider";
import { useWebBack } from "../../web/history";
import { ticketTheme, type Ticket, type TicketDestination } from "./ticket";

// Do not load the artwork on ordinary sessions, the catalogue or the sign-in path.
// A lazy component remembers a rejected load. Each room and explicit retry needs a fresh one.
const createSurface = () => React.lazy(() => import("./TicketSurface"));

type Props = {
  ticket: Ticket;
  hideAmounts: boolean;
  haptics: boolean;
  close: (ticket: Ticket, destination?: TicketDestination) => void;
};

class TicketBoundary extends React.Component<{ children: React.ReactNode; onFailure: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function TicketRoom({ ticket, hideAmounts, haptics, close }: Props) {
  const theme = ticketTheme(useAppearance(), "interfaceStyles" in appearanceOptions);
  const mute = !useSoundEnabled();
  const reduce = useReducedMotionSetting();
  const settings = useMemo(() => ({ theme, mute, reduce, hideAmounts, haptics }), [theme, mute, reduce, hideAmounts, haptics]);
  const [state, setState] = useState<"loading" | "active" | "failed">("loading");
  const [TicketSurface, setSurface] = useState(createSurface);
  const retry = () => {
    setSurface(createSurface);
    setState("loading");
  };
  const ready = useCallback(() => setState("active"), []);
  const failed = useCallback(() => setState("failed"), []);
  const dismiss = () => close(ticket);
  useWebBack(true, dismiss);
  useEffect(() => {
    if (state !== "loading") return;
    const timer = setTimeout(failed, 15_000);
    return () => clearTimeout(timer);
  }, [state, failed]);

  return <Modal visible transparent statusBarTranslucent animationType={reduce ? "none" : "fade"}
    onRequestClose={dismiss}>
    <SafeAreaView style={styles.page} accessibilityViewIsModal>
      {state === "failed" ? <View style={styles.problem}>
        <Txt tone="onHero" accessibilityRole="alert">تعذّر عرض الكوبون. يمكنكِ استعادته من مركز الإشعارات.</Txt>
        <Button title="إعادة المحاولة" onPress={retry} />
        <Button title="مركز الإشعارات" onPress={() => close(ticket, "inbox")} />
        <Button title="إغلاق" onPress={dismiss} />
      </View> : <TicketBoundary onFailure={failed}>
        <React.Suspense fallback={null}>
          <TicketSurface initial={ticket} settings={settings} close={close} ready={ready} failed={failed} />
        </React.Suspense>
        {state === "loading" && <View style={styles.loading}>
          <ActivityIndicator color="#ffe3a6" accessibilityLabel="فتح كوبون القرعة" />
          <Button title="لاحقاً" onPress={dismiss} />
        </View>}
      </TicketBoundary>}
      <ToastLayer />
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "rgba(0,25,16,.42)" },
  loading: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 24 },
  problem: { flex: 1, padding: 24, justifyContent: "center", gap: 16, backgroundColor: "#0b3822" },
});
