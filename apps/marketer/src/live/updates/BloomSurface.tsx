import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, AppState, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { landRun, ToastLayer } from "@naturecare/ui";
import { useReducedMotionSetting } from "../../design/motion";
import { pressFeedback } from "../../design/press";
import { font } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { allowedAction, type BloomModel, type BloomCommand } from "./bloomProgress";

// Do not evaluate the large asset module on a normal launch. Metro caches it on first use.
function bloomAssets(): { html: string; flower: string } {
  return require("../../../.expo/bloom-v9.json");
}

export function BloomSurface({ model, action }: { model: BloomModel; action: (name: BloomCommand) => void }) {
  // Only materialise the full scene when it is open. Progress must never reload the WebView.
  const reduce = useReducedMotionSetting();
  const source = useMemo(() => {
    const { html, flower } = bloomAssets();
    return { html: html.replace("@@FLOWER@@", flower) };
  }, []);
  const web = useRef<WebView<object>>(null);
  const [loaded, setLoaded] = useState(false);
  const [painted, setPainted] = useState(false);
  const [active, setActive] = useState(() => AppState.currentState !== "background");
  const insets = useSafeAreaInsets();
  const fallback = useCallback(() => action("fallback"), [action]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", value => setActive(value === "active"));
    return () => listener.remove();
  }, []);
  // Cannot wait forever for a broken or disabled system WebView. This timer never affects the download.
  const latest = useRef(fallback);
  useEffect(() => { latest.current = fallback; }, [fallback]);
  useEffect(() => {
    if (painted || !active) return;
    const timeout = setTimeout(() => latest.current(), 6000);
    return () => clearTimeout(timeout);
  }, [painted, active]);

  const payload = JSON.stringify({ ...model, active, reduce }).replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  useEffect(() => {
    if (loaded) web.current?.injectJavaScript("window.renderBloom(" + payload + ");true;");
  }, [loaded, payload]);

  function receive(event: WebViewMessageEvent) {
    const command = event.nativeEvent.data;
    if (command === "ready") { setLoaded(true); return; }
    if (command === "painted") { setPainted(true); return; }
    if (allowedAction(model.stage, command)) action(command);
  }
  function back() {
    if (!painted || !web.current) action("close");
    else web.current.injectJavaScript("window.bloomBack();true;");
  }
  return <Modal visible statusBarTranslucent navigationBarTranslucent onRequestClose={back} hardwareAccelerated>
    <View style={[styles.host, { paddingTop: insets.top, paddingBottom: insets.bottom,
      paddingLeft: insets.left, paddingRight: insets.right }]}>
      <WebView ref={web} style={styles.host} source={source} onMessage={receive} originWhitelist={["about:blank"]}
        allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
        onShouldStartLoadWithRequest={request => request.url === "about:blank"}
        javaScriptCanOpenWindowsAutomatically={false} domStorageEnabled={false} mixedContentMode="never"
        setSupportMultipleWindows={false} mediaPlaybackRequiresUserAction={false} showsVerticalScrollIndicator={false}
        onRenderProcessGone={fallback} onError={fallback} onContentProcessDidTerminate={fallback} />
    </View>
    <ToastLayer />
  </Modal>;
}

type NoticeProps = { model: BloomModel; open: () => void; floating?: boolean; dismiss?: () => void };

export function BloomNotice({ model, open, floating = false, dismiss }: NoticeProps) {
  const safe = useSafeAreaInsets();
  const flower = useMemo(() => ({ uri: bloomAssets().flower }), []);
  const reduced = useReducedMotionSetting();
  const [enter] = useState(() => new Animated.Value(0));
  const offer = model.stage === "offer";
  const ready = model.stage === "ready";
  const label = offer ? "تحديث جديد متاح" : ready ? "جاهز للتثبيت" : model.stage === "pause" ? "التحميل متوقّف" :
    model.stage === "verify" ? "جارٍ التحقّق" : model.stage === "lost" ? "تعذّر إكمال التحميل" : "تحميل التحديث";
  const details = offer ? "الإصدار " + model.version + " · " + (model.total / 1048576).toFixed(1) + " م.ب" :
    ready ? "" : model.percent + "%";
  useEffect(() => {
    if (reduced) {
      enter.setValue(1);
      return;
    }
    const duration = 520;
    const animation = Animated.timing(enter, { toValue: 1, duration, useNativeDriver: true });
    return landRun(animation, () => enter.setValue(1), duration);
  }, [enter, reduced]);
  const scale = enter.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.66, 1.04, 1] });
  return <Animated.View style={[styles.wrap, !offer && styles.island, floating && { position: "absolute",
    top: safe.top + 52, left: safe.left + 8, elevation: 10, zIndex: 10 },
    { opacity: enter, transform: [{ scale }] }]}>
    <View style={styles.group}>
    <Pressable style={({ pressed }) => [styles.shrink, pressFeedback(pressed, { reduced })]}
      onPress={open} testID="update-notice" accessibilityRole="button" accessibilityLabel={label + " " + details}>
      <LinearGradient colors={offer ? ["#fffdf5", "#fdf5db"] : ["#102a20", "#061a14"]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, !offer && styles.dark]}>
        <Image source={flower} resizeMethod="resize" resizeMode="contain" style={styles.flower} />
        <View style={styles.copy}>
          <Text style={[styles.title, !offer && styles.gold]}>{label}</Text>
          {!!details && <Text style={[styles.subtitle, !offer && styles.gold]}>{details}</Text>}
        </View>
        <View style={[styles.action, !offer && styles.glass]}>
          <Text style={styles.link}>{offer ? "عرض" : ready ? "تثبيت الآن" : "توسيع"}</Text>
        </View>
      </LinearGradient>
    </Pressable>
    {floating && dismiss && <Pressable accessibilityRole="button" accessibilityLabel="إخفاء شريط التحديث" onPress={dismiss}
      style={({ pressed }) => [styles.dismiss, pressFeedback(pressed, { reduced })]}>
      <Text style={styles.link}>×</Text>
    </Pressable>}
    </View>
  </Animated.View>;
}
const styles = StyleSheet.create({
  host: { flex: 1, backgroundColor: "#021811" },
  group: { ...rtlRow, alignItems: "center" },
  shrink: { flexGrow: 1, flexShrink: 1 },
  dismiss: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#102a20", alignItems: "center", justifyContent: "center" },
  wrap: { marginHorizontal: "4%", marginBottom: 12, maxWidth: "92%" },
  island: { alignSelf: "center", marginHorizontal: 0 },
  card: { ...rtlRow, alignItems: "center", minHeight: 77, gap: 10, borderWidth: 1, borderRadius: 21,
    borderColor: "#d5b66b91", paddingVertical: 6, paddingHorizontal: 10 },
  dark: { minHeight: 68, borderRadius: 50, borderColor: "#bf9d56" },
  flower: { width: 42, height: 42 },
  copy: { flexShrink: 1, flexGrow: 1 },
  title: { color: "#103d29", fontSize: 15, textAlign: "right", fontFamily: font.bold },
  subtitle: { color: "#48573d", fontSize: 12, textAlign: "right" },
  gold: { color: "#fff1cd" },
  action: { borderRadius: 16, minHeight: 44, paddingHorizontal: 12, justifyContent: "center", backgroundColor: "#10472a" },
  glass: { backgroundColor: "#ffe3a118" },
  link: { fontSize: 13, fontFamily: font.bold, color: "#fff8e0" },
});
