import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { CloudOff, RefreshCw } from "lucide-react-native";
import Animated, { cancelAnimation, FadeInUp, FadeOutUp, LinearTransition, ReduceMotion, useAnimatedStyle,
  useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { useReducedMotionSetting } from "../../design/motion";
import { formatDate } from "../../design/format";
import { font, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { sinceLabel } from "./changes";
import { ordersCount } from "./outboxModel";
import { rtlRow } from "./controls";

// Shown above every tab while the app works from the copy saved on the phone: what is cached, from when, and how many
// orders wait to be sent. It slides down from the header when the connection drops and back up when it returns.
// While a check is running the cloud breathes (waiting is the only motion that repeats); reduced motion keeps it still.
// The web app may run on a computer as well as a phone: it names «هذا الجهاز» there.
const savedPlace = Platform.OS === "web" ? "هذا الجهاز" : "الهاتف";

export function OfflineBanner({ syncedAt, waiting, asks, checking, retry, openQueue }: {
  syncedAt: number;
  waiting: number;
  /** One of them waits for her word on its Express: it is not sent by itself. */
  asks: boolean;
  checking: boolean;
  retry: () => void;
  openQueue?: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const breathe = useSharedValue(1);
  useEffect(() => {
    if (!checking || reduced) { cancelAnimation(breathe); breathe.set(1); return; }
    breathe.set(withRepeat(withSequence(withTiming(0.45, { duration: 700 }), withTiming(1, { duration: 700 })), -1));
    return () => cancelAnimation(breathe);
  }, [checking, reduced, breathe]);
  const cloud = useAnimatedStyle(() => ({ opacity: breathe.get() }));
  const since = sinceLabel(syncedAt, now);
  return (
    <Animated.View entering={FadeInUp.duration(240).reduceMotion(ReduceMotion.System)} exiting={FadeOutUp.duration(170).reduceMotion(ReduceMotion.System)}
      layout={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
      accessibilityRole="summary" accessibilityLiveRegion="polite" testID="offline-banner"
      accessibilityLabel={`دون اتصال. البيانات المعروضة محفوظة على ${savedPlace} ${since}${waiting ? `، و${ordersCount(waiting)} بانتظار الإرسال` : ""}`}
      style={styles.banner}>
      <View style={styles.row}>
        <Animated.View style={[styles.icon, cloud]} aria-hidden><CloudOff size={18} strokeWidth={2} color={color.warning} /></Animated.View>
        <View style={styles.flex}>
          <Txt kind="small" tone="warning" style={styles.bold}>{checking ? "جارٍ التحقق من الاتصال…" : "دون اتصال · نسخة محفوظة"}</Txt>
          <Txt kind="caption" tone="warning" numberOfLines={2}>آخر تحديث {since} · {formatDate(new Date(syncedAt).toISOString())}</Txt>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="إعادة المحاولة" accessibilityState={{ busy: checking, disabled: checking }}
          disabled={checking} onPress={retry} hitSlop={4} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          {({ pressed }) => <MotionIcon icon={RefreshCw} size={18} color={color.warning} pressed={pressed || checking} />}
        </Pressable>
      </View>
      {waiting > 0 && <Pressable accessibilityRole="button" accessibilityLabel={`${ordersCount(waiting)} بانتظار الإرسال، عرض الطلبات المحفوظة`}
        disabled={!openQueue} onPress={openQueue} style={({ pressed }) => [styles.queue, pressed && styles.pressed]}>
        <View style={styles.dot} />
        <Txt kind="caption" tone="warning" style={[styles.flex, styles.bold]}>{ordersCount(waiting)} بانتظار الإرسال · {asks ? "طلب Express يُرسل بعد تأكيدك" : "يُرسل تلقائياً عند الاتصال"}</Txt>
        {openQueue && <Txt kind="caption" tone="warning">عرض</Txt>}
      </Pressable>}
    </Animated.View>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  banner: { marginHorizontal: space.md, marginBottom: space.xs, backgroundColor: color.warningSoft, borderRadius: corners.md,
    paddingVertical: space.xs, paddingHorizontal: space.md, gap: 2 },
  row: { ...rtlRow, gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: color.surface },
  action: { width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: touch / 2 },
  pressed: { opacity: 0.7 },
  queue: { ...rtlRow, gap: space.sm, minHeight: 36, borderTopWidth: 1, borderColor: color.warning + "33" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.warning, marginHorizontal: 11 },
}));
