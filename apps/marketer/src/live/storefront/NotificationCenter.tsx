import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Linking, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { TeamChat } from "./TeamChat";
import { Bell, BellOff, MessageCircle, X } from "lucide-react-native";
import Animated, { interpolate, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { timing, useReducedMotionSetting } from "../../design/motion";
import { Txt } from "../../design/kit";
import { ToastLayer } from "@naturecare/ui";
import { ValuePulse } from "../../design/ValuePulse";
import { usePalette } from "../../design/Theme";
import { continuous, font, radius, space, touch } from "../../design/tokens";
import { IconButton, rtlRow } from "./controls";
import type { NoticeOrigin } from "./NotificationBell";
import { bellMode, pushStatus, useSignal } from "../../design/icons";
import { push } from "../push";
import { openPushSheet } from "../web/PushSheet";
import { place as pushPlace } from "../web/webPush";

// Why order alerts do not reach this phone, in words, and the setting that brings them back. The inbox itself stays
// open whatever the cause.
const problems = {
  muted: { line: "تنبيهات الطلبات متوقفة في التطبيق على هذا الهاتف.", action: "تفعيلها من «حسابي»" },
  denied: { line: "إذن الإشعارات مرفوض في إعدادات الهاتف، فلا تصلك التنبيهات خارج التطبيق.", action: "إعدادات التنبيهات" },
  channel: { line: "قناة «تحديثات الطلبات» متوقفة في إعدادات الهاتف.", action: "إعدادات التنبيهات" },
  // The web app: the action opens the notifications sheet (web/PushSheet.tsx), with this browser's steps.
  webMuted: { line: "تنبيهات الطلبات غير مفعّلة في هذا المتصفح.", action: "تفعيلها" },
  webDenied: { line: "إذن الإشعارات مرفوض في المتصفح، فلا تصلك التنبيهات خارج التطبيق.", action: "خطوات السماح" },
  webInstall: { line: "على iPhone تصل التنبيهات بعد إضافة NatureCare إلى الشاشة الرئيسية.", action: "كيف أفعّلها" },
  webUnavailable: { line: "هذا المتصفح لا يستقبل التنبيهات خارج التطبيق.", action: "ماذا أفعل" },
} as const;
type Problem = keyof typeof problems;
/** The problem's line; in the home-screen app and the installed app the web's lines speak of the device, not a browser. */
function problemLine(problem: Problem): string {
  if (Platform.OS !== "web" || (problem !== "webMuted" && problem !== "webDenied")) return problems[problem].line;
  const { here, asker } = pushPlace();
  if (asker === "المتصفح") return problems[problem].line;
  return problem === "webMuted" ? `تنبيهات الطلبات غير مفعّلة على ${here}.` : `إذن الإشعارات مرفوض في إعدادات ${asker}، فلا تصلك التنبيهات خارج التطبيق.`;
}

/** The phone's alert state, read again when she comes back from the settings. */
function useAlertProblem(): Problem | undefined {
  const status = useSignal(pushStatus);
  const mode = bellMode(status);
  const [channelOff, setChannelOff] = useState(false);
  const check = useCallback(() => {
    // The web app reads the browser's state (reviews set the phone's through the bell's stand-in event).
    void push.status().then((status) => pushStatus.set(status)).catch(() => {});
    if (Platform.OS !== "android") return;
    void Notifications.getNotificationChannelAsync("order_updates")
      .then((channel) => setChannelOff(!!channel && channel.importance === AndroidImportance.NONE)).catch(() => {});
  }, []);
  useEffect(() => {
    check();
    const listener = AppState.addEventListener("change", (state) => { if (state === "active") check(); });
    return () => listener.remove();
  }, [check]);
  if (status?.web) {
    if (mode === "denied") return "webDenied";
    if (status.web === "install") return "webInstall";
    if (!status.configured) return "webUnavailable";
    return mode === "muted" ? "webMuted" : undefined;
  }
  if (mode === "denied") return "denied";
  if (mode === "muted") return "muted";
  return mode === "on" && channelOff ? "channel" : undefined;
}

export function NotificationCenter({ origin, unread, close, openAlerts, onChatClosed, children }: {
  onChatClosed?: () => void;
  origin?: NoticeOrigin; unread: number; close: () => void;
  /** The app's own alert setting («حسابي»), when the alerts are off in the app rather than on the phone. */
  openAlerts?: () => void;
  children: React.ReactNode;
}) {
  const color = usePalette();
  const [chatOpen, setChatOpen] = useState(false);
  const problem = useAlertProblem();
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();
  const reduced = useReducedMotionSetting();
  const progress = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closing = useRef(false);
  // The final frame. The list inside is laid out once at this size, so its rows never measure a bell-sized width.
  // A phone uses the whole width; a tablet or a wide window keeps a readable panel under the bell, which sits at the
  // header's left end (its end in RTL).
  const width = Math.min(viewport.width - 16 - insets.left - insets.right, 560);
  const height = viewport.height - insets.top - insets.bottom - 16;
  const left = 8 + insets.left;
  const top = 8 + insets.top;
  const from = { x: origin?.x ?? left + width - 52, y: origin?.y ?? top + 4, width: origin?.width ?? 48, height: origin?.height ?? 48 };
  // Reduced motion is read live: turned on while the centre grows, the frame jumps to its place (never while closing).
  useEffect(() => { if (!closing.current) progress.set(reduced ? 1 : timing(1, 340)); }, [progress, reduced]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  // The surface grows out of the bell: its frame moves from the bell's to the final one, and clips what is inside.
  const surface = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      left: from.x + (left - from.x) * p, top: from.y + (top - from.y) * p,
      width: from.width + (width - from.width) * p, height: from.height + (height - from.height) * p,
      borderRadius: interpolate(p, [0, 1], [Math.min(from.width, from.height) / 2, 24]),
      opacity: interpolate(p, [0, 0.06, 1], [0, 1, 1]),
    };
  });
  // The content stays where it will rest on screen while the frame uncovers it, and fades in once the frame is wide.
  const content = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: interpolate(p, [0, 0.4, 0.85], [0, 0, 1]),
      transform: [{ translateX: (left - from.x) * (1 - p) }, { translateY: (top - from.y) * (1 - p) }],
    };
  });
  function dismiss() {
    if (closing.current) return;
    closing.current = true;
    progress.set(reduced ? 0 : timing(0, 220));
    timer.current = setTimeout(close, reduced ? 0 : 220);
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { dismiss(); return true; });
    return () => sub.remove();
  });
  // Her own choice is quiet; a refusal or a browser that cannot receive them is a warning.
  const quiet = problem === "muted" || problem === "webMuted";
  const settings = () => {
    if (problem?.startsWith("web")) { openPushSheet(); return; }
    if (problem === "muted") { openAlerts?.(); return; }
    void Linking.openSettings().catch(() => {});
  };
  return <Modal transparent statusBarTranslucent animationType="none" onRequestClose={dismiss}>
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, backdrop]}><Pressable accessibilityLabel="إغلاق الإشعارات" accessibilityRole="button" onPress={dismiss} style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }]} /></Animated.View>
      <Animated.View testID="notice-surface" style={[styles.surface, { backgroundColor: color.ivory, borderColor: color.line }, surface]}>
        <Animated.View testID="notice-content" style={[styles.content, { width, height }, content]}>
          <View style={[styles.header, { borderColor: color.line, backgroundColor: color.surface }]}>
            <View style={[styles.mark, { backgroundColor: color.brandSoft }]}><Bell color={color.brand} size={20} /></View>
            <View style={styles.fill}>
              <Txt kind="heading" accessibilityRole="header">الإشعارات</Txt>
              <ValuePulse value={unread}><Txt kind="caption" numeric tone={unread ? "brand" : "soft"} style={unread ? styles.bold : undefined}>
                {unread ? `${unread} غير مقروء` : "كل إشعاراتك مقروءة"}</Txt></ValuePulse>
            </View>
            {!!onChatClosed && <IconButton icon={MessageCircle} label="مراسلة مشرفة الفريق" onPress={() => setChatOpen(true)} />}
            <IconButton icon={X} label="إغلاق مركز الإشعارات" onPress={dismiss} />
          </View>
          {problem && <View style={[styles.alerts, { backgroundColor: quiet ? color.surfaceAlt : color.warningSoft, borderColor: color.line }]}>
            <BellOff size={16} color={quiet ? color.inkSoft : color.warning} aria-hidden />
            <Txt kind="caption" tone={quiet ? "soft" : "warning"} style={styles.fill} testID="bell-mode-note">
              {problemLine(problem)} تبقى الإشعارات هنا متاحة.</Txt>
            <Pressable accessibilityRole="button" accessibilityLabel={problems[problem].action} onPress={settings} testID="alerts-settings" hitSlop={4}
              style={({ pressed }) => [styles.alertsAction, { borderColor: color.brand, backgroundColor: color.surface, opacity: pressed ? 0.7 : 1 }]}>
              <Txt kind="caption" tone="brand" style={styles.bold}>{problems[problem].action}</Txt>
            </Pressable>
          </View>}
          <View style={styles.fill}>{children}</View>
        </Animated.View>
      </Animated.View>
    </View>
    {/* A toast fired while the centre is open shows above it, below the status bar, not behind its window. */}
    {onChatClosed && chatOpen && <TeamChat close={() => { setChatOpen(false); onChatClosed(); }} />}
    <ToastLayer />
  </Modal>;
}
const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  surface: { position: "absolute", borderWidth: 1, overflow: "hidden", ...continuous },
  content: { position: "absolute", left: 0, top: 0 },
  header: { ...rtlRow, paddingHorizontal: space.md, paddingVertical: space.xs, gap: space.sm, borderBottomWidth: 1 },
  mark: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  alerts: { ...rtlRow, gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  alertsAction: { minHeight: touch - 8, justifyContent: "center", paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1 },
  bold: { fontFamily: font.bold },
});
