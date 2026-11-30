import React, { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Bell } from "lucide-react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence } from "react-native-reanimated";
import { timing } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { useFeedback } from "../../design/Feedback";
import { Txt } from "../../design/kit";
import { IconButton } from "./controls";
import type { Notice } from "./activity";
import { noticeArrival } from "./noticeArrival";

export function NotificationBell({ notices, unread, open }: { notices?: Notice[]; unread: number; open: () => void }) {
  const color = usePalette();
  const feedback = useFeedback();
  const seen = useRef<Set<string> | undefined>(undefined);
  const angle = useSharedValue(0);
  useEffect(() => {
    if (!notices) return;
    const { fresh, seen: next } = noticeArrival(seen.current, notices);
    seen.current = next;
    if (fresh) {
      angle.set(withSequence(timing(-24, 100), timing(24, 150), timing(-16, 140), timing(10, 130), timing(0, 240)));
      feedback();
    }
  }, [notices, angle, feedback]);
  const motion = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.get()}deg` }] }));
  return <View>
    <IconButton icon={Bell} label={unread ? `الإشعارات، ${unread} غير مقروء` : "الإشعارات"} onPress={open}
      visual={<Animated.View pointerEvents="none" accessible={false} style={motion}><Bell size={20} color={color.ink} strokeWidth={1.8} /></Animated.View>} />
    {unread > 0 && <View pointerEvents="none" accessible={false} style={[styles.badge, { backgroundColor: color.danger }]}>
      <Txt kind="caption" maxFontSizeMultiplier={1} style={[styles.count, { color: color.surface }]}>{unread > 99 ? "99+" : String(unread)}</Txt>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  badge: { position: "absolute", top: 0, right: -3, minWidth: 20, height: 20, paddingHorizontal: 3, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  count: { fontSize: 11, lineHeight: 17, textAlign: "center", writingDirection: "ltr" },
});
