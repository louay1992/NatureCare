import React, { useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { ArrowDownToLine, CircleCheck, Flower2, RefreshCw, Sparkles } from "lucide-react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence } from "react-native-reanimated";
import { Button, Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { usePalette } from "../../design/Theme";
import { timing } from "../../design/motion";
import { radius, space } from "../../design/tokens";
import { Sheet } from "../storefront/controls";
import { PreviewController, type PreviewDriver } from "./controller";
import previewLabels from "./labels.json";
import { RankGallery } from "../rank/RankGallery";
import { PortalScenes } from "./PortalScenes";
import { BrandIcon, useIconStyle, useVisit } from "../../design/icons";

/** Web reviews only (the browser has no OTA updates): `window.__naturecarePreviewDriver = { check, fetch, reload }` stands
 *  in for expo-updates, so a review can drive the fetch's real waiting and results. Never read on Android or iOS. */
type SimulatedDriver = { check: PreviewDriver["check"]; fetch: PreviewDriver["fetch"]; reload: PreviewDriver["reload"] };
const simulatedDriver = () => Platform.OS === "web" ? (globalThis as { __naturecarePreviewDriver?: SimulatedDriver }).__naturecarePreviewDriver : undefined;

function Tools() {
  const color = usePalette();
  const [confirming, setConfirming] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [scenes, setScenes] = useState(false);
  const [controller] = useState(() => {
    const simulated = simulatedDriver();
    return new PreviewController(simulated ? { enabled: () => true, ...simulated } : {
      enabled: () => Platform.OS !== "web" && Updates.isEnabled,
      check: Updates.checkForUpdateAsync,
      fetch: Updates.fetchUpdateAsync,
      reload: Updates.reloadAsync,
    });
  });
  // «متحرّك وتفاعلي»: the fetch's arrows follow the controller's real phases; the two sparkles glow once per real visit
  // (the launch, a return from the background) or on a press.
  const animated = useIconStyle() === "animated";
  const visit = useVisit("preview-tools", true);
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const busy = ["checking", "downloading", "restarting"].includes(state.phase);
  const revision = Updates.updateId?.slice(0, 8) || process.env.EXPO_PUBLIC_PREVIEW_REVISION?.slice(0, 12) || "تأسيسية";
  return <View style={{ backgroundColor: color.surface, borderBottomWidth: 1, borderColor: color.line, paddingHorizontal: space.lg, paddingVertical: space.xs, gap: space.xs }}>
    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.sm }}>
      <View style={{ flex: 1, minWidth: 120, gap: space.xs }}>
        <Txt kind="small" tone="brand">{previewLabels.title} · {Constants.expoConfig?.version}</Txt>
        <Txt kind="caption" tone="soft" style={{ writingDirection: "ltr", textAlign: "right" }}>{revision}</Txt>
      </View>
      <Button small icon={RefreshCw} loading={busy} title={state.phase === "ready" ? "تطبيق المعاينة" : "جلب آخر تعديل"}
        variant={state.phase === "ready" ? "primary" : "secondary"}
        brandIcon={animated ? ({ ink }) => <BrandIcon name="fetch" phase={state.phase} size={19} color={ink} classic={{ lucide: RefreshCw }} /> : undefined}
        style={{ maxWidth: "100%" }} onPress={state.phase === "ready" ? () => setConfirming(true) : () => { void controller.check(); }} />
      {/* Review of the living rank badge: every rank, scene, touch and upgrade (no account data). */}
      <Button small icon={Sparkles} variant="ghost" title="معرض اللقب الحي" style={{ maxWidth: "100%" }}
        brandIcon={animated ? ({ ink, pressed }) => <BrandIcon name="sparkles" pressed={pressed} visit={visit ? `preview-tools:${visit}` : undefined} delay={120} size={19} color={ink} classic={{ lucide: Sparkles }} /> : undefined}
        onPress={() => setGallery(true)} />
      {/* The Plus portal's scenes, played on the flower itself (the bar stays open so one can follow another). */}
      <Button small icon={Flower2} variant={scenes ? "secondary" : "ghost"} title="حركات شعار Plus" style={{ maxWidth: "100%" }}
        hint={scenes ? "يخفي قائمة الحركات" : "يعرض قائمة الحركات لتشغيلها على الشعار"} onPress={() => setScenes((open) => !open)} />
    </View>
    {scenes && <PortalScenes />}
    {gallery && <RankGallery onClose={() => setGallery(false)} />}
    {state.phase !== "idle" && <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, paddingBottom: space.xs }}>
      {state.phase === "current" && <MotionIcon icon={CircleCheck} size={16} color={color.success} selected />}
      <Txt kind="caption" tone={state.phase === "error" ? "danger" : "soft"} accessibilityLiveRegion="polite" style={{ flex: 1 }}>{state.message}</Txt>
    </View>}
    {busy && <TransferLine />}
    {confirming && <Sheet title="تطبيق المعاينة" busy={state.phase === "restarting"} onClose={() => setConfirming(false)}
      footer={<>
        <Button title="حفظت عملي، طبّقي المعاينة" icon={RefreshCw} loading={state.phase === "restarting"} onPress={() => { void controller.restart(); }} />
        <Button title="لاحقاً" variant="ghost" disabled={state.phase === "restarting"} onPress={() => setConfirming(false)} />
      </>}>
      <View style={{ alignSelf: "flex-end", padding: space.md, borderRadius: radius.lg, backgroundColor: color.brandSoft }}>
        <MotionIcon icon={ArrowDownToLine} size={28} color={color.brand} selected />
      </View>
      <Txt kind="heading">معاينتك الجديدة جاهزة</Txt>
      <Txt tone="soft">سيُعاد فتح التطبيق لتطبيق التعديل. احفظي أي طلب أو تعديل مفتوح أولاً؛ اختيار «لاحقاً» يُبقي عملك الحالي كما هو.</Txt>
      <View style={{ padding: space.md, backgroundColor: color.surfaceAlt, borderRadius: radius.md, gap: space.xs }}>
        <Txt kind="small">النسخة الحالية · {Constants.expoConfig?.version}</Txt>
        <Txt kind="caption" tone="soft" style={{ writingDirection: "ltr", textAlign: "right" }}>{revision}</Txt>
      </View>
      <Txt kind="small" tone={state.phase === "restarting" ? "brand" : "soft"} accessibilityLiveRegion="polite">{state.message}</Txt>
    </Sheet>}
  </View>;
}

// A live transfer is deliberately indeterminate: its position never claims a
// percentage the update API did not return. Pause when backgrounded/reduced.
function TransferLine() {
  const color = usePalette();
  const reduced = useReducedMotion();
  const phase = useSharedValue(0.18);
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (active && !reduced) phase.set(withRepeat(withSequence(timing(0.82, 650), timing(0.18, 650)), -1));
    else { cancelAnimation(phase); phase.set(0.5); }
    return () => cancelAnimation(phase);
  }, [active, reduced, phase]);
  const pulse = useAnimatedStyle(() => ({ opacity: phase.get(), transform: [{ scaleX: 0.4 + phase.get() * 0.6 }] }));
  return <View accessible={false} style={{ height: 3, borderRadius: radius.pill, overflow: "hidden", backgroundColor: color.brandSoft }}>
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color.brand, borderRadius: radius.pill }, pulse]} />
  </View>;
}
export function PreviewTools() {
  return process.env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" ? <Tools /> : null;
}
