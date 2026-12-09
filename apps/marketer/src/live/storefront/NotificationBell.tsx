import React, { useEffect, useRef } from "react";
import { AppState, Keyboard, Platform, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Bell } from "lucide-react-native";
import Animated, { ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence } from "react-native-reanimated";
import { timing } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { useFeedback } from "../../design/Feedback";
import { moveFocus } from "../../design/moveFocus";
import { Txt } from "../../design/kit";
import { IconButton } from "./controls";
import type { Notice } from "./activity";
import { noticeArrival } from "./noticeArrival";
import { BellGlyph, IconBadge, bellLabel, bellMode, pushStatus, useBell, useBellBeat, useIconStyle, useSignal, type BellMode } from "../../design/icons";
import { push } from "../push";
export type NoticeOrigin = { x: number; y: number; width: number; height: number };
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Web reviews only: `dispatchEvent(new CustomEvent(SIMULATED_PUSH_STATUS, { detail: { configured, bound, permission } }))`
 *  stands in for the phone's notification state, which the browser does not have. */
export const SIMULATED_PUSH_STATUS = "naturecare:push-status";

/** The header bell. «كلاسيكي» is the drawn bell as it was; «متحرّك وتفاعلي» is the family's bell (BellIcon).
 *  `expanded`: the centre it opens is on screen; when it closes back to this screen the bell takes the focus again. */
export function NotificationBell(props: { notices?: Notice[]; unread: number; open: (origin: NoticeOrigin) => void; visit?: string; delay?: number; expanded?: boolean }) {
  const style = useIconStyle();
  return style === "animated" ? <AnimatedBell {...props} />
    : <ClassicBell notices={props.notices} unread={props.unread} open={props.open} expanded={props.expanded} />;
}

/** The centre closed back to the screen of the bell that opened it: the keyboard focus (web) or TalkBack's (phone)
 *  returns to the bell, also when Back from a notice drew this bell anew. A notice opened from the centre unmounts the
 *  bell with it, so it never takes the focus from the screen she opened. */
function useFocusOnClose(expanded: boolean | undefined) {
  const button = useRef<React.ComponentRef<typeof Pressable>>(null);
  const was = useRef(expanded);
  useEffect(() => {
    const closed = !!was.current && !expanded;
    was.current = expanded;
    if (!closed) return;
    // After the centre's window has gone: the phone's dialog closes on its own frame, so TalkBack waits a moment.
    const timer = setTimeout(() => moveFocus(button.current), Platform.OS === "web" ? 0 : 300);
    return () => clearTimeout(timer);
  }, [expanded]);
  return button;
}

/** The phone's notification state for the bell: read when it appears and whenever the app comes back to the front. */
function useBellMode(): BellMode {
  const status = useSignal(pushStatus);
  useEffect(() => {
    let active = true;
    const read = () => { void push.status().then((s) => { if (active) pushStatus.set(s); }).catch(() => {}); };
    read();
    const listener = AppState.addEventListener("change", (state) => { if (state === "active") read(); });
    const web = globalThis as unknown as { addEventListener?: Window["addEventListener"]; removeEventListener?: Window["removeEventListener"] };
    const simulate = (event: Event) => {
      const detail = (event as CustomEvent<{ configured?: unknown; bound?: unknown; permission?: unknown }>).detail;
      pushStatus.set({ configured: detail?.configured === true, bound: detail?.bound === true, permission: String(detail?.permission ?? "unavailable") });
    };
    if (Platform.OS === "web") web.addEventListener?.(SIMULATED_PUSH_STATUS, simulate);
    return () => {
      active = false;
      listener.remove();
      if (Platform.OS === "web") web.removeEventListener?.(SIMULATED_PUSH_STATUS, simulate);
    };
  }, []);
  return bellMode(status);
}

function AnimatedBell({ notices, unread, open, visit, delay = 0, expanded }: { notices?: Notice[]; unread: number; open: (origin: NoticeOrigin) => void; visit?: string; delay?: number; expanded?: boolean }) {
  const color = usePalette();
  const button = useFocusOnClose(expanded);
  const feedback = useFeedback();
  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const mode = useBellMode();
  const bell = useBell({ notices, unread, mode, visit });
  const beat = useBellBeat(bell.state);
  const { motion, seq } = bell.state;
  // A new notification while the bell is on screen: the same tap of the phone as before.
  useEffect(() => { if (motion === "arrive") feedback(); }, [motion, seq, feedback]);
  function expand() {
    Keyboard.dismiss();
    bell.press();
    feedback();
    anchor.current?.measureInWindow((x, y, width, height) => open({ x, y, width, height }));
  }
  return <View ref={anchor} collapsable={false}>
    <IconButton ref={button} icon={Bell} label={bellLabel(unread, mode)} onPress={expand}
      visual={({ pressed }) => <BellGlyph state={bell.state} pressed={pressed} color={color.brand} halo={color.surface} delay={delay} size={24} testID="brand-icon-bell" />} />
    <IconBadge count={unread} tone="danger" beat={beat} entrance={motion === "ring" ? { seq, delay: delay + 120 } : undefined}
      style={styles.badge} testID="brand-badge-bell" />
  </View>;
}

function ClassicBell({ notices, unread, open, expanded }: { notices?: Notice[]; unread: number; open: (origin: NoticeOrigin) => void; expanded?: boolean }) {
  const color = usePalette();
  const button = useFocusOnClose(expanded);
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
    <IconButton ref={button} icon={Bell} label={unread ? `الإشعارات، ${unread} غير مقروء` : "الإشعارات"} onPress={expand}
      visual={<Animated.View pointerEvents="none" accessible={false} style={motion}>
        <Svg width={27} height={27} viewBox="0 0 40 40" fill="none">
          <AnimatedPath animatedProps={outline} strokeDasharray={92} d="M10 18a10 10 0 0120 0v7l4 5H6l4-5z" stroke={color.brand} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill={color.brandSoft} />
          <Path d="M16 34a5 5 0 008 0M20 5V3" stroke={color.brand} strokeWidth={2.3} strokeLinecap="round" />
          {unread > 0 && <><Path d="M5 11L3 8M35 11l2-3" stroke={color.brand} strokeWidth={2} strokeLinecap="round" /><Circle cx={29} cy={8} r={3} fill={color.gold} /></>}
        </Svg>
      </Animated.View>} />
    {unread > 0 && <View pointerEvents="none" accessible={false} style={[styles.badge, { backgroundColor: color.danger }]}>
      <Txt kind="caption" maxFontSizeMultiplier={1} numeric style={[styles.count, { color: color.surface }]}>{unread > 99 ? "99+" : String(unread)}</Txt>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  badge: { position: "absolute", top: 0, right: -3, minWidth: 20, height: 20, paddingHorizontal: 3, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  count: { fontSize: 11, lineHeight: 17, textAlign: "center", writingDirection: "ltr" },
});
