import { RowLayer } from "../plus/portal/RowLayer";
import { JasmineIcon } from "../../design/JasmineIcon";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { ChevronLeft, ChevronRight, UserPlus, UsersRound, Wallet } from "lucide-react-native";
import { endTouchHere } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { font } from "../../design/tokens";
import { useJasmine, usePalette } from "../../design/Theme";
import { useFeedback } from "../../design/Feedback";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { useWebBack } from "../web/history";
import { Sheet } from "./controls";
import { leafAction, orbitHit, satelliteScale, satelliteWidth, teamSize, type TeamLayout, type TeamAccess, type TeamShortcut } from "./teamAccess";

export type DockProps = {
  rowFlow?: import("../plus/portal/rowFlow").RowFlow;
  free?:boolean;
  preference: TeamAccess;
  pending: number;
  open: (target?: TeamShortcut) => void;
};
const actions = [
  { key: "requests", title: "الانضمام", label: "طلبات الانضمام", Icon: UserPlus },
  { key: "members", title: "المسوّقات", label: "المسوّقات", Icon: UsersRound },
  { key: "finance", title: "المالية", label: "مالية الفريق", Icon: Wallet },
] as const;
const center = { alignItems: "center", justifyContent: "center" } as const;
const circle = { ...center, position: "absolute", width: teamSize, height: teamSize, borderRadius: teamSize / 2, borderWidth: 1 } as const;

function Satellite({ index, layout, hot, choose }: {
  index: number; layout: TeamLayout; hot: boolean; choose: () => void;
}) {
  const c = usePalette();
  const reduced = useReducedMotionSetting(),jasmine=useJasmine();
  const progress = useSharedValue(reduced ? 1 : 0);
  const emphasis = useSharedValue(1);
  const { x, y } = layout.offsets[index];
  useEffect(() => {
    emphasis.set(reduced ? 1 : withTiming(hot ? satelliteScale : 1, { duration: jasmine?132:100, easing: EASE_OUT }));
  }, [hot, reduced, emphasis,jasmine]);
  useEffect(() => {
    progress.set(reduced ? 1 : withTiming(1, { duration: (jasmine?244:196) + index * 23, easing: EASE_OUT }));
  }, [progress, reduced, index,jasmine]);
  const style = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateX: x * (progress.get() - 1) }, { translateY: y * (progress.get() - 1) },
      { scale: (0.6 + 0.4 * progress.get()) * emphasis.get() }],
  }));
  const { title, label, key } = actions[index];
  return <Animated.View testID={`satellite-${key}${hot ? "-hot" : ""}`} style={[circle, style, { width: satelliteWidth, left: layout.x + x - satelliteWidth / 2, top: layout.y + y - teamSize / 2,
    height:80,borderRadius:21,backgroundColor: hot ? c.brandSoft : c.surface, borderColor: hot ? c.brand : c.gold }]}>
    <Pressable testID={`orbit-${key}`} accessibilityRole="button" accessibilityLabel={label} onPress={choose}
      style={({ pressed }) => [StyleSheet.absoluteFill, center, { opacity: pressed ? 0.58 : 1 }]}>
      <JasmineIcon name={index===0?"useradd":index===1?"people":"wallet"} size={39}/>
      <Txt kind="caption" numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontFamily: font.bold }}>{title}</Txt>
    </Pressable>
  </Animated.View>;
}

// The responder owns only the visible handle. Its siblings never intercept list scrolling while closed.
export function TeamDock({ rowFlow, free, preference, pending, open, layout, width, onExpand }: DockProps & {
  layout: TeamLayout; width: number; onExpand: (active: boolean) => void;
}) {
  const c = usePalette();
  const tick = useFeedback();
  const reduced = useReducedMotionSetting(),jasmine=useJasmine();
  const leaf = preference.mode === "leaf";
  const [menu, setMenu] = useState<"orbit" | "preview" | null>(null);
  const [hot, setHot] = useState(-1);
  const drag = useSharedValue(0);
  const down = useSharedValue(0);
  const pointer = useRef<{ x: number; y: number; id: string; expanded: boolean; hover: number } | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const slide = useAnimatedStyle(() => ({ opacity: 1 - down.get() * 0.16, transform: [{ translateX: drag.get() }, { scale: reduced ? 1 : 1 - down.get() * 0.04 }] }));
  const clear = useCallback(() => {
    clearTimeout(hold.current);
    pointer.current = null;
    setHot(-1);
    down.set(0);
    drag.set(reduced ? 0 : withTiming(0, { duration: 160, easing: EASE_OUT }));
    setMenu(null);
    onExpand(false);
    return true;
  }, [drag, down, reduced, onExpand]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => { if (state !== "active") clear(); });
    return () => { sub.remove(); clearTimeout(hold.current); pointer.current = null; onExpand(false); };
  }, [clear, onExpand]);
  useWebBack(menu === "orbit", clear);
  useEffect(() => {
    if (menu !== "orbit") return;
    const back = BackHandler.addEventListener("hardwareBackPress", clear);
    return () => back.remove();
  }, [menu, clear]);
  function choose(key?: TeamShortcut) { clear(); tick(); open(key); }
  function expand() {
    onExpand(true);
    setMenu(leaf || !layout.offsets.length ? "preview" : "orbit");
    tick();
  }
  function start(e: GestureResponderEvent) {
    if (menu || e.nativeEvent.touches.length > 1) { clear(); return; }
    const { pageX, pageY, identifier } = e.nativeEvent;
    const point = { x: pageX, y: pageY, id: String(identifier), expanded: false, hover: -1 };
    pointer.current = point;
    down.set(reduced ? 1 : withTiming(1, { duration: 90 }));
    if (!leaf) hold.current = setTimeout(() => {
      if (pointer.current !== point) return;
      point.expanded = true;
      expand();
    }, jasmine?330:295);
  }
  function update(e: GestureResponderEvent, end: boolean) {
    const point = pointer.current;
    if (!point) return;
    const { pageX, pageY, identifier, touches } = e.nativeEvent;
    if (String(identifier) !== point.id || touches.length > 1) { clear(); return; }
    const dx = pageX - point.x, dy = pageY - point.y;
    const distance = Math.hypot(dx, dy);
    if (leaf) {
      const inward = dx * layout.sign;
      if (!end) {
        if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) { clear(); return; }
        if (inward > 10) onExpand(true);
        drag.set(layout.sign * Math.min(Math.max(0, inward), 150, width * 0.48));
        return;
      }
      const result = leafAction(inward, dy, width);
      clear();
      if (result === "open") choose();
      if (result === "preview") expand();
      return;
    }
    if (!point.expanded && distance > 14) { clearTimeout(hold.current); point.expanded = true; expand(); }
    const index = orbitHit(layout.offsets, dx, dy);
    if (end) {
      clearTimeout(hold.current);
      pointer.current = null;
      down.set(0);
      if (!point.expanded) choose();
      else if (index >= 0) choose(actions[index].key);
      else if (distance > 20 && layout.offsets.length) clear();
    } else if (point.hover !== index) {
      point.hover = index;
      setHot(index);
      if (index >= 0) tick();
    }
  }
  const Chevron = layout.sign === -1 ? ChevronLeft : ChevronRight;
  const preview = () => { if (menu) clear(); else if (leaf) expand(); else choose(); };
  const diameter=rowFlow?Math.min(57,Math.max(48,width*.145)):44;
  const label = pending ? `فريقي، ${pending} طلب انضمام` : "فريقي";
  return <>
    {menu === "orbit" && <>
      <Pressable testID="orbit-dismiss" accessibilityRole="button" accessibilityLabel="إغلاق الاختصارات" onPress={clear}
        style={({ pressed }) => [StyleSheet.absoluteFill, { backgroundColor: "rgba(13,32,47,0.46)", opacity: pressed ? 0.74 : 1 }]} />
      {actions.map((a, i) => <Satellite key={a.key} index={i} hot={hot === i} layout={layout} choose={() => choose(a.key)} />)}
    </>}
    <RowLayer flow={rowFlow} free={!!menu} reduced={reduced}>
    <Animated.View testID="supervisor-team-entry" accessible accessibilityRole="button" accessibilityLabel={menu ? "إغلاق الاختصارات" : label}
      accessibilityHint={leaf ? "اسحبي للداخل للمعاينة أو أبعد لفتح فريقي" : "اضغطي مطوّلاً لاختصارات الفريق"}
      accessibilityState={{ expanded: !!menu }}
      accessibilityActions={[{ name: "activate" }, { name: "longpress", label: "اختصارات الفريق" }]}
      onAccessibilityAction={e => e.nativeEvent.actionName === "longpress" ? expand() : preview()}
      onStartShouldSetResponder={() => true} onResponderGrant={start} onResponderMove={e => update(e, false)}
      onResponderRelease={e => { endTouchHere(e); update(e, true); }} onResponderTerminate={clear} onResponderTerminationRequest={() => false}
      onTouchStart={e => { if (e.nativeEvent.touches.length > 1) clear(); }}
      {...(Platform.OS === "web" ? { tabIndex: 0 as const, onClick: (e: unknown) => { if ((e as { detail?: number }).detail === 0) preview(); },
        onKeyDown: (event: unknown) => {
          const e = event as React.KeyboardEvent;
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); preview(); }
          else if (e.key === "ArrowUp") { e.preventDefault(); expand(); }
          else if (e.key === "Escape") clear();
        } } : {})}
      style={[circle, { top: layout.y - 32, left: layout.x - 32, backgroundColor: c.brandSoft, borderColor: c.brand,
        elevation: 5, shadowColor: c.ink, shadowRadius: 6, shadowOpacity: 0.18, shadowOffset: { width: 0, height: 3 } },
        leaf && { width: 52, left: layout.x - 26, borderTopRightRadius: layout.sign === -1 ? 9 : 32,
          borderTopLeftRadius: layout.sign === -1 ? 32 : 9, borderBottomLeftRadius: layout.sign === -1 ? 9 : 32,
          borderBottomRightRadius: layout.sign === -1 ? 32 : 9 }, free && {top:layout.y-diameter/2,left:layout.x-diameter/2,width:diameter,height:diameter,backgroundColor:c.surface,borderColor:c.gold,borderWidth:1.6,elevation:0,shadowOpacity:0}, slide, Platform.OS === "web" && webStyle]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, center]}>
        {free ? <JasmineIcon name="people" size={diameter*.8} /> : <>
        {!leaf && <View style={[StyleSheet.absoluteFill, { margin: -5, borderWidth: 1, borderStyle: "dashed", borderColor: c.brand, borderRadius: 37 }]} />}
        <UsersRound size={23} color={c.brand} aria-hidden />
        {leaf ? <Chevron size={17} color={c.brand} aria-hidden /> :
          <Txt kind="caption" tone="brand" maxFontSizeMultiplier={1.15} style={{ fontFamily: font.bold }}>{menu ? "إغلاق" : "فريقي"}</Txt>}
        </>}
        {pending > 0 && <View style={{ ...center, position: "absolute", right: -3, top: -5, minWidth: 23, height: 23, borderRadius: 15, paddingHorizontal: 3, backgroundColor: c.danger, ...(free ? {minWidth:18,height:18,top:-3,right:-2} : {}) }}>
          <Txt kind="caption" numeric maxFontSizeMultiplier={1} style={{ color: "#fff", fontFamily: font.bold,...(free?{fontSize:10,lineHeight:15}:{}) }}>{pending > 99 ? "99+" : pending}</Txt>
        </View>}
      </View>
    </Animated.View>
    </RowLayer>
    {menu === "preview" && <Sheet title="فريقي" onClose={clear}>
      <Txt tone="soft">{pending ? `طلبات الانضمام بانتظاركِ في فرقكِ · ${pending}` : "لا توجد طلبات انضمام معلّقة حالياً."}</Txt>
      {actions.map(({ key, label, Icon }) => <Button key={key} title={label} testID={`peek-${key}`} variant="secondary" icon={Icon} onPress={() => choose(key)} />)}
      <Button title="فتح فريقي" testID="peek-summary" onPress={() => choose()} />
    </Sheet>}
  </>;
}
const webStyle = { pointerEvents: "auto", touchAction: "none", userSelect: "none", cursor: "pointer" } as const;
