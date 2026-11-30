import React, { useEffect, useRef } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Bell } from "lucide-react-native";
import Animated, { ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence } from "react-native-reanimated";
import { timing } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { useFeedback } from "../../design/Feedback";
import { Txt } from "../../design/kit";
import { IconButton } from "./controls";
import type { Notice } from "./activity";
import { noticeArrival } from "./noticeArrival";
export type NoticeOrigin = { x: number; y: number; width: number; height: number };
const AnimatedPath = Animated.createAnimatedComponent(Path);

export function NotificationBell({ notices, unread, open }: { notices?: Notice[]; unread: number; open: (origin: NoticeOrigin) => void }) {
  const color = usePalette();
  const feedback = useFeedback();
  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const seen = useRef<Set<string> | undefined>(undefined);
  const angle = useSharedValue(0);
  const draw = useSharedValue(1);
  const arrival = () => {
    angle.set(withSequence(ReduceMotion.System, timing(-22, 90), timing(22, 125), timing(-12, 110), timing(7, 100), timing(0, 190)));
    draw.set(withSequence(ReduceMotion.System, timing(0.45, 70), timing(1, 290)));
  };
  useEffect(() => {
    if (!notices) return;
    const { fresh, seen: next } = noticeArrival(seen.current, notices);
    seen.current = next;
    if (fresh) {
      angle.set(withSequence(ReduceMotion.System, timing(-22, 90), timing(22, 125), timing(-12, 110), timing(7, 100), timing(0, 190)));
      feedback();
    }
  }, [notices, angle, feedback]);
  const motion = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.get()}deg` }] }));
  const outline = useAnimatedProps(() => ({ strokeDashoffset: 92 * (1 - draw.get()) }));
  function expand() {
    Keyboard.dismiss();
    arrival();
    anchor.current?.measureInWindow((x, y, width, height) => open({ x, y, width, height }));
  }
  return <View ref={anchor} collapsable={false}>
    <IconButton icon={Bell} label={unread ? `الإشعارات، ${unread} غير مقروء` : "الإشعارات"} onPress={expand}
      visual={<Animated.View pointerEvents="none" accessible={false} style={motion}>
        <Svg width={27} height={27} viewBox="0 0 40 40" fill="none">
          <AnimatedPath animatedProps={outline} strokeDasharray={92} d="M10 18a10 10 0 0120 0v7l4 5H6l4-5z" stroke={color.brand} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill={color.brandSoft} />
          <Path d="M16 34a5 5 0 008 0M20 5V3" stroke={color.brand} strokeWidth={2.3} strokeLinecap="round" />
          {unread > 0 && <><Path d="M5 11L3 8M35 11l2-3" stroke={color.brand} strokeWidth={2} strokeLinecap="round" /><Circle cx={29} cy={8} r={3} fill={color.gold} /></>}
        </Svg>
      </Animated.View>} />
    {unread > 0 && <View pointerEvents="none" accessible={false} style={[styles.badge, { backgroundColor: color.danger }]}>
      <Txt kind="caption" maxFontSizeMultiplier={1} style={[styles.count, { color: color.surface }]}>{unread > 99 ? "99+" : String(unread)}</Txt>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  badge: { position: "absolute", top: 0, right: -3, minWidth: 20, height: 20, paddingHorizontal: 3, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  count: { fontSize: 11, lineHeight: 17, textAlign: "center", writingDirection: "ltr" },
});
