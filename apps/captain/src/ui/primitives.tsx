import { useAnimatedValue } from "./animation";
import { barTabs, parseTabs } from "../domain/navigation";
import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  AppState,
  Pressable,
  Text as NativeText,
  View,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  ScrollView,
  PixelRatio,
  useWindowDimensions,
  AccessibilityInfo,
  type TextProps,
  type ViewStyle,
  type StyleProp,
  type ScrollViewProps,
  type GestureResponderEvent,
} from "react-native";
import { SvgXml } from "react-native-svg";
import Reanimated, { LinearTransition } from "react-native-reanimated";
import { EASE_IN_OUT } from "./easing";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { landRun, duration as motionDuration, ease } from "@naturecare/ui";
import { defaults, type Preferences } from "../domain/preferences";
import { palettes, type Palette } from "./palettes";
import { family } from "./fonts";
import { REACH, faceOf, lineOf, sizeWithin, widthOf } from "./face";
import { roomStyle } from "@naturecare/ui/src/textRoom";
import paths from "./icon-paths.json";
/** Horizontal strip for RTL: starts at the right edge, and fades its edges where more chips hide (Dqnamo Scroll Fade List, roadmap ع4). */
export function RtlStrip({ fade, ...props }: ScrollViewProps & { fade?: string }) {
  const ref = useRef<React.ElementRef<typeof ScrollView>>(null),
    placed = useRef(false),
    width = useRef(0),
    content = useRef(0);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = (x: number) => {
    const max = content.current - width.current;
    const next = { left: max > 4 && x > 4, right: max > 4 && x < max - 4 };
    setEdges((e) => (e.left === next.left && e.right === next.right ? e : next));
  };
  const edge = (side: "left" | "right", color: string) => (
    <LinearGradient
      pointerEvents="none"
      colors={side === "left" ? [color, color + "00"] : [color + "00", color]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={{ position: "absolute", top: 0, bottom: 0, [side]: 0, width: 28 }}
    />
  );
  return (
    <View style={{ position: "relative" }}>
      <ScrollView
        {...props}
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(event) => {
          measure(event.nativeEvent.contentOffset.x);
          props.onScroll?.(event);
        }}
        onLayout={(event) => {
          const next = event.nativeEvent.layout.width;
          if (width.current && next !== width.current) ref.current?.scrollToEnd({ animated: false });
          width.current = next;
          measure(Math.max(0, content.current - next));
          props.onLayout?.(event);
        }}
        onContentSizeChange={(w, h) => {
          content.current = w;
          if (w && !placed.current) {
            ref.current?.scrollToEnd({ animated: false });
            placed.current = true;
          }
          measure(Math.max(0, w - width.current));
          props.onContentSizeChange?.(w, h);
        }}
      />
      {!!fade && edges.left && edge("left", fade)}
      {!!fade && edges.right && edge("right", fade)}
    </View>
  );
}
export const UiContext = createContext<{
  prefs: Preferences;
  motion: boolean;
  blurTarget: React.RefObject<React.ElementRef<typeof View> | null> | null;
}>({
  prefs: defaults,
  motion: true,
  blurTarget: null,
});
export function useTheme() {
  return themes[useContext(UiContext).prefs.theme];
}
export function useMotion() {
  return useContext(UiContext).motion;
}
export function useSystemReducedMotion() {
  const [system, setSystem] = useState(()=>Platform.OS==="web"&&typeof window!=="undefined"
    &&!!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  useEffect(() => {
    if (Platform.OS==="web" && typeof window!=="undefined" && window.matchMedia) {
      const media=window.matchMedia("(prefers-reduced-motion: reduce)");
      const read=()=>setSystem(media.matches);
      read();
      if (media.addEventListener) {media.addEventListener("change",read);return ()=>media.removeEventListener("change",read);}
      media.addListener(read);
      return ()=>media.removeListener(read);
    }
    let live=true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(live)setSystem(value);}).catch(()=>{});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setSystem,
    );
    return () => { live=false; subscription.remove(); };
  }, []);
  return system;
}
/** How much the captain's own letter size and his phone's enlarge a text. */
export function useLetters() {
  const { fontScale } = useWindowDimensions(), { prefs } = useContext(UiContext);
  return Math.max(1, fontScale) * (prefs.font === "large" ? 1.15 : 1);
}
/**
 * The size at which an amount stands whole in its `room`, `most` at best. An amount never wraps (the currency is joined by
 * a no-break space) and an ellipsis would hide digits, so a long one is smaller from the start; adjustsFontSizeToFit
 * stays as a second guard where the platform has it (not on the web).
 */
export function useFit() {
  const letters = useLetters();
  return (amount: string, room: number, most: number) => sizeWithin(widthOf(amount), room, most, letters);
}

/**
 * A bottom-bar label. It stays on one line and shrinks to fit its slot rather than wrap or cut off ("بيع خا…" on a
 * narrow phone with large system text); the system text size is capped so five slots still fit at 360dp.
 */
export function TabLabel({ children, color, size = 12 }: { children: string; color: string; size?: number }) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      maxFontSizeMultiplier={1.25}
      style={{ fontSize: size, fontWeight: "700", color, textAlign: "center", alignSelf: "stretch", paddingHorizontal: 2 }}
    >
      {children}
    </Text>
  );
}
export function Text({ style, ...props }: TextProps) {
  const { prefs } = useContext(UiContext);
  const { s } = useTheme();
  const flat = StyleSheet.flatten(style),
    scale = prefs.font === "large" ? 1.15 : 1;
  const size = flat?.fontSize || 16, fontSize = size * scale;
  // A line of its own is kept unless the letters would run into each other.
  const lineHeight = (flat?.lineHeight ? Math.max(flat.lineHeight, size * 1.2) : lineOf(size)) * scale;
  // The phone's own letter size comes on top of both.
  const system = props.allowFontScaling === false ? 1 : Math.min(PixelRatio.getFontScale(), props.maxFontSizeMultiplier || Infinity);
  return (
    <NativeText
      // Android's high-quality line breaking measures joined Arabic runs narrower than they draw, so the last word of a
      // chip or a pill fell onto a hidden second line («كشف القبض» → «كشف», «كيف تكوّن؟» → «كيف»). Simple breaking
      // measures what it draws.
      textBreakStrategy="simple"
      {...props}
      style={[
        s.text,
        style,
        { fontSize, lineHeight, fontFamily: flat?.fontFamily || family(faceOf(flat?.fontWeight)), fontWeight: "normal" },
        roomStyle(flat, fontSize * system, lineHeight * system, REACH),
      ]}
    />
  );
}
export function Icon({
  name,
  size = 22,
  color,
}: {
  name: string;
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  const p = (paths as Record<string, string>)[name] || paths.box;
  return (
    <SvgXml
      xml={`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color || colors.primary}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`}
      width={size}
      height={size}
    />
  );
}
export type Tone = "info" | "success" | "warning" | "danger" | "neutral";
export function toneColors(colors: Palette, tone: Tone) {
  return tone === "info"
    ? { ink: colors.info, fill: colors.infoFill }
    : tone === "success"
      ? { ink: colors.green, fill: colors.successFill }
      : tone === "warning"
        ? { ink: colors.warning, fill: colors.warningFill }
        : tone === "danger"
          ? { ink: colors.red, fill: colors.dangerFill }
          : { ink: colors.muted, fill: colors.soft };
}
/** Primary button (Motion UI "button" + Dqnamo Tactile): 52 high pill, 17 label as verb + object, a darker 3px
 *  edge under the face that compresses to 1px while pressed, and a 97% press with a spring back. */
/** A three-stop path for waiting inside a single action. It never indicates a completed transaction. */
function SavingMark({color}:{color:string}) {
  const phase=useAnimatedValue(0);
  const motion=useMotion();
  useEffect(()=>{
    if(!motion) return;
    const run=Animated.loop(Animated.timing(phase,{toValue:1,duration:940,easing:ease.breathe,
      isInteraction:false,useNativeDriver:Platform.OS!=="web"}));
    const sync=(state:string)=>{
      run.stop();phase.setValue(0);
      if(state==="active"){run.reset();run.start();}
    };
    sync(AppState.currentState||"active");
    const sub=AppState.addEventListener("change",sync);
    return ()=>{sub.remove();run.stop();};
  },[motion,phase]);
  if(!motion)return <Icon name="hourglass" color={color} size={16}/>;
  return <View style={{width:22,height:20,flexDirection:"row-reverse",alignItems:"center",justifyContent:"space-between"}} pointerEvents="none">
    {[0,1,2].map(n=>{
      const inputRange=[.06+.21*n,.27+.21*n,.48+.21*n];
      return <Animated.View key={n} style={{
        width:5,height:5,borderRadius:3,backgroundColor:color,
        opacity:phase.interpolate({inputRange,outputRange:[.56,1,.56],extrapolate:"clamp"}),
        transform:[{translateY:phase.interpolate({inputRange,outputRange:[0,-4,0],extrapolate:"clamp"})}],
      }}/>;
    })}
  </View>;
}

export function Button({
  label,
  onPress,
  icon,
  color,
  outline = false,
  accent = false,
  compact = false,
  field = false,
  disabled = false,
  busy,
  style,
  testID,
  about,
}: {
  label: string;
  /** What it is about, for a screen reader, where several buttons on a page say the same word. */
  about?: string;
  onPress: (event: GestureResponderEvent) => void;
  icon?: string;
  color?: string;
  outline?: boolean;
  accent?: boolean;
  compact?:boolean;
  field?:boolean;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors, s } = useTheme();
  // Existing forms already bind their progress text and disabled state to the pending request.
  const pending=busy??(disabled&&/^جار[ٍي]?\s/.test(label));
  const locked=disabled||pending;
  // The red and the green of words are pale at night: under white words a filled button takes the ground made for it.
  const fill = outline ? color || colors.primary
    : color === colors.red ? colors.dangerAction
    : color === colors.green ? colors.action
    : color || (accent ? colors.accent : colors.action);
  const ink = field && disabled && !pending ? colors.muted : outline ? fill : accent ? colors.onAccent : "#fff";
  const ground = field && disabled && !pending ? colors.card
    : outline ? (field && color === colors.green ? colors.successFill : colors.soft) : fill;
  const edge = outline ? "transparent" : accent ? "#A9833D" : color ? "rgba(0,0,0,0.28)" : colors.navy;
  const v = useAnimatedValue(1),
    sink = useAnimatedValue(0);
  const motion = useMotion();
  const native = Platform.OS !== "web";
  useEffect(()=>{
    // Release even if a pending request disables the target before its press-out.
    if(!motion||locked) {v.stopAnimation();sink.stopAnimation();v.setValue(1);sink.setValue(0);}
    return ()=>{v.stopAnimation();sink.stopAnimation();};
  },[v,sink,motion,locked]);
  return (
    <Animated.View
      style={[{ minWidth: 0, flexShrink: 1, transform: [{ scale: v }] }, style]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={about?label+": "+about:label}
        testID={testID}
        disabled={locked}
        aria-busy={pending}
        accessibilityState={{ disabled:locked,busy:pending }}
        onPress={onPress}
        onPressIn={() => {
          if (!motion) return;
          Animated.parallel([
            Animated.timing(v,{toValue:.973,duration:motionDuration.press,easing:ease.out,useNativeDriver:native,isInteraction:false}),
            Animated.timing(sink, { toValue: 2, duration: 90, useNativeDriver: native }),
          ]).start();
        }}
        onPressOut={() => {
          if (!motion||locked) return;
          Animated.parallel([
            Animated.timing(v,{toValue:1,duration:motionDuration.feedback,easing:ease.out,useNativeDriver:native,isInteraction:false}),
            Animated.timing(sink, { toValue: 0, duration: 140, useNativeDriver: native }),
          ]).start();
        }}
        style={({pressed})=>[
          { borderRadius: field ? 13 : 26, backgroundColor: outline || field ? "transparent" : edge, paddingBottom: outline || field ? 0 : 3 },
          disabled && !pending && !field && { opacity: 0.53 },
          !motion && pressed && {opacity:.78},
        ]}
      >
        <Animated.View
          style={[
            s.button,
            compact&&{minHeight:48,paddingHorizontal:3,gap:5,borderRadius:13},
            {
              backgroundColor: ground,
              borderColor: outline ? colors.border : ground,
              borderWidth: outline && !field ? 1 : 0,
              ...(field ? {borderRadius:13,minHeight:compact?48:52} : {}),
              transform: [{ translateY: sink }],
            },
          ]}
        >
          {pending ? <SavingMark color={ink} /> : icon && (
            <View style={{ flexShrink: 0 }}>
              <Icon name={icon} color={ink} size={compact?16:20} />
            </View>
          )}
          <Text numberOfLines={Platform.OS==="web"||label.length>18?2:1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.buttonText,compact&&{fontSize:14}, { color: ink }]}>
            {label}
          </Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
/** Status badge (Design Motion): the state's name, its icon, a 12% tint; 22 high, 12 text. */
export function StatusBadge({
  label,
  color,
  tone,
  icon,
}: {
  label: string;
  color?: string;
  tone?: Tone;
  icon?: string;
}) {
  const { colors, s } = useTheme();
  const t = tone ? toneColors(colors, tone) : { ink: color || colors.primary, fill: (color || colors.primary) + "1F" };
  return (
    <View
      style={[
        s.row,
        {
          alignSelf: "flex-end",
          flexShrink: 1,
          backgroundColor: t.fill,
          borderRadius: 11,
          paddingHorizontal: 9,
          minHeight: 24,
          gap: 4,
        },
      ]}
    >
      {icon && <Icon name={icon} size={14} color={t.ink} />}
      <Text
        style={{
          fontSize: 12,
          lineHeight: 20,
          fontWeight: "700",
          color: t.ink,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
/** Compact back control at the top of a sub-page (replaces full-width "back" buttons). */
export function BackBar({ label, onPress, title }: { label: string; onPress: () => void; title?: string }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  return (
    <View style={[s.row, { gap: 10 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
        style={({ pressed }) => [s.iconButton, pressed && { backgroundColor: colors.soft }, pressed && motion && { transform: [{ scale: 0.96 }] }]}>
        {/* RTL: "back" points to the right, where the reader came from. */}
        <Icon name="back" size={20} color={colors.text} />
      </Pressable>
      {!!title && (
        <Text accessibilityRole="header" style={[s.pageTitle, { flex: 1 }]}>
          {title}
        </Text>
      )}
    </View>
  );
}
/** Segmented tabs with a sliding indicator (Motion UI 7A, Code & Chill 25). */
export function SegmentTabs<K extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: K; label: string; badge?: number }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [width, setWidth] = useState(0);
  const pos = useAnimatedValue(0);
  const index = Math.max(0, items.findIndex((i) => i.key === value));
  const slot = width / Math.max(1, items.length);
  // A narrow slot (five tabs on a 320 px phone) keeps the whole label and leaves the count to the screen.
  const compact = slot > 0 && slot < 72;
  useEffect(() => {
    const to = slot * (items.length - 1 - index);
    if (motion) Animated.spring(pos, { toValue: to, damping: 24, stiffness: 230, useNativeDriver: Platform.OS !== "web" }).start();
    else pos.setValue(to);
  }, [slot, index, items.length, motion, pos]);
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 8)}
      style={{ flexDirection: "row-reverse", backgroundColor: colors.soft, borderRadius: 18, padding: 4 }}
    >
      {width > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{ position: "absolute", top: 4, bottom: 4, left: 4, width: slot, borderRadius: 14, backgroundColor: colors.paper, transform: [{ translateX: pos }] }}
        />
      )}
      {items.map((i) => {
        const on = i.key === value;
        return (
          <Pressable
            key={i.key}
            accessibilityRole="tab"
            accessibilityLabel={i.label}
            aria-selected={on}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(i.key)}
            style={[s.row, { flex: 1, minHeight: 48, justifyContent: "center", gap: compact ? 3 : 6 }]}
          >
            {/* Not selectable: a quick double tap on the web would otherwise highlight the label. */}
            <Text numberOfLines={1} selectable={false} style={{ fontSize: compact ? 12 : 13, lineHeight: 21, fontWeight: "700", color: on ? colors.primary : colors.muted }}>
              {i.label}
            </Text>
            {!!i.badge && !compact && (
              <View style={{ minWidth: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.accent }}>
                <Text style={{ fontSize: 11, lineHeight: 18, color: colors.onAccent, textAlign: "center" }}>{i.badge}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
/** Copy with feedback (Motion UI 3): the icon turns into a check and "تم النسخ" shows for a moment. */
export function CopyButton({ value, label, compact }: { value: string; label: string; compact?:boolean }) {
  const { colors, s } = useTheme();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={done ? "تم النسخ" : "نسخ " + label}
      onPress={() => {
        void import("expo-clipboard").then((c) => c.setStringAsync(value)).then(() => setDone(true)).catch(() => {});
      }}
      style={[s.row, { minHeight: 48, minWidth: 48, paddingHorizontal: 12, borderRadius: 16, justifyContent: "center", gap: 6, backgroundColor: done ? colors.successFill : colors.soft },compact&&{minWidth:44,minHeight:44,paddingHorizontal:5,backgroundColor:"transparent"}]}
    >
      <Icon name={done ? "check" : "copy"} size={18} color={done ? colors.green : colors.primary} />
      {done && !compact && <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: colors.green }}>تم النسخ</Text>}
    </Pressable>
  );
}
/** A section that opens and closes; the chevron turns 180° (Motion UI 4). */
export function Accordion({ title, children, initiallyOpen = false, testID, tool, subtitle }: { subtitle?:string; tool?:React.ReactNode; title: string; children: React.ReactNode; initiallyOpen?: boolean; testID?: string }) {
  const { colors, s } = useTheme();
  const [open, setOpen] = useState(initiallyOpen);
  const turn = useAnimatedValue(initiallyOpen ? 1 : 0);
  const motion = useMotion();
  useEffect(() => {
    if (motion) Animated.timing(turn, { toValue: open ? 1 : 0, duration: 220, useNativeDriver: Platform.OS !== "web" }).start();
    else turn.setValue(open ? 1 : 0);
  }, [open, motion, turn]);
  return (
    <View style={[s.card, { padding: 0 }]} testID={testID}>
      <View style={[s.row,{paddingHorizontal:tool?12:0,flexWrap:"wrap"}]}><Pressable accessibilityRole="button" accessibilityLabel={subtitle ? title + " " + subtitle : title} aria-expanded={open} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={[s.row, { minHeight: 52, flex:1, paddingHorizontal: tool?0:16, justifyContent: "space-between" }]}>
        {subtitle?<View style={[s.row,{gap:6,flexShrink:1,flexWrap:"wrap"}]}>
          <Icon name="box" size={17}/><Text style={{fontWeight:"700"}}>{title}</Text>
          <Text style={{fontSize:13,color:colors.muted}}>{subtitle}</Text>
        </View>:<Text style={{ fontWeight: "700", flex: 1 }}>{title}</Text>}
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: subtitle ? ["-90deg","0deg"] : ["90deg", "-90deg"] }) }] }}>
          <Icon name="chev" size={16} color={colors.muted} />
        </Animated.View>
      </Pressable>{tool}</View>
      {open && <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>{children}</View>}
    </View>
  );
}
/** Flexible switch (reference 23 / Motion UI 7B): the thumb stretches about 30% mid-way and springs back while
 *  the track changes colour; off is neutral, on is the brand. RTL: on sits at the start (left). */
export function FlexSwitch({ value, onChange, label, testID }: { value: boolean; onChange: (v: boolean) => void; label: string; testID?: string }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const pos = useAnimatedValue(value ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.spring(pos, { toValue: value ? 1 : 0, useNativeDriver: false, speed: 14, bounciness: 9 }).start();
    else pos.setValue(value ? 1 : 0);
  }, [value, motion, pos]);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      aria-checked={value}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      hitSlop={8}
      style={{ minWidth: 48, minHeight: 48, justifyContent: "center" }}
    >
      <Animated.View
        style={{
          width: 54,
          height: 32,
          borderRadius: 16,
          padding: 3,
          backgroundColor: pos.interpolate({ inputRange: [0, 1], outputRange: [colors.rule, colors.action] }),
        }}
      >
        <Animated.View
          style={{
            position: "absolute",
            top: 3,
            right: pos.interpolate({ inputRange: [0, 1], outputRange: [3, 25] }),
            width: pos.interpolate({ inputRange: [0, 0.5, 1], outputRange: [26, 34, 26], extrapolate: "clamp" }),
            height: 26,
            borderRadius: 13,
            backgroundColor: "#FFFFFF",
            shadowColor: "#000",
            shadowOpacity: 0.18,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: 1 },
            elevation: 2,
          }}
        />
      </Animated.View>
    </Pressable>
  );
}
/** A number that rolls from its previous value to the new one (Motion UI 1), instant with reduced motion. */
export function RollingNumber({ value, format, style, lines, testID }: { value: number; format: (n: number) => string; style?: TextProps["style"]; lines?: number; testID?: string }) {
  const motion = useMotion();
  const [shown, setShown] = useState(value);
  const [precision, setPrecision] = useState(Number.isInteger(value) ? 0 : 2);
  const from = useRef(value);
  useEffect(() => {
    if (!motion || from.current === value) {
      from.current = value;
      setShown(value);
      setPrecision(Number.isInteger(value) ? 0 : 2);
      return;
    }
    const start = from.current, delta = value - start, began = Date.now();
    // Whole-number counters keep their integer steps. Custody may contain cents after a peer transfer, including
    // a transition from/to a whole amount: never round the final money away while its accessible name stays exact.
    setPrecision(Number.isInteger(start) && Number.isInteger(value) ? 0 : 2);
    let frame = 0, active = true;
    const tick = () => {
      if (!active) return;
      const t = Math.min(1, (Date.now() - began) / 400);
      const next = t === 1 ? value : start + delta * (1 - Math.pow(1 - t, 3));
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [value, motion]);
  const rounded = precision ? Math.round(shown * 100) / 100 : Math.round(shown);
  return <Text testID={testID} numberOfLines={lines} style={style} accessibilityLabel={format(value)}>{format(rounded)}</Text>;
}
export function Card({
  children,
  style,
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { s } = useTheme();
  return <View testID={testID} style={[s.card, style]}>{children}</View>;
}
export function Hero({
  label,
  value,
  icon = "wallet",
  detail,
}: {
  label: string;
  value: string;
  icon?: string;
  detail?: string;
}) {
  const { colors, s } = useTheme();
  const fit = useFit(), { width } = useWindowDimensions();
  return (
    <LinearGradient
      colors={[colors.navy, colors.navy]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.hero}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
        <View style={s.row}>
          <Text style={{ color: colors.headerText, fontSize: 14, flex: 1 }}>
            {label}
          </Text>
          <Icon name={icon} color={colors.headerText} size={28} />
        </View>
        <Text
          testID="hero-value"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={{
            // The page's margins and its own.
            fontSize: fit(value, Math.min(width, 760) - 24 - 48, 30),
            fontWeight: "700",
            color: "#fff",
          }}
        >
          {value}
        </Text>
        {!!detail && (
          <Text style={{ color: colors.headerText, fontSize: 13 }}>
            {detail}
          </Text>
        )}
      </View>
    </LinearGradient>
  );
}
export function Empty({
  title = "لا توجد بيانات بعد",
  detail,
  icon = "box",
  testID,
  children,
}: {
  title?: string;
  detail?: string;
  icon?: string;
  testID?: string;
  /** An optional way forward under the text (one action). */
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Card testID={testID} style={{ alignItems: "center", paddingVertical: 32, gap: 12 }}>
      <View
        style={{ backgroundColor: colors.soft, padding: 20, borderRadius: 48 }}
      >
        <Icon name={icon} size={40} color={colors.muted} />
      </View>
      <Text style={{ fontWeight: "700", textAlign: "center" }}>{title}</Text>
      {detail && (
        <Text style={{ color: colors.muted, textAlign: "center" }}>
          {detail}
        </Text>
      )}
      {children}
    </Card>
  );
}
export type ScreenMotionKind = "fade" | "forward" | "back";
const screenMotion = {
  fade: { duration: motionDuration.feedback, distance: 0, opacity: 0.94 },
  forward: { duration: motionDuration.enter, distance: -28, opacity: 0.88 },
  back: { duration: motionDuration.enter, distance: 28, opacity: 0.88 },
} satisfies Record<ScreenMotionKind, { duration: number; distance: number; opacity: number }>;

export function Motion({
  children,
  identity,
  testID,
  fill = true,
  kind = "fade",
}: {
  children: React.ReactNode;
  identity: string;
  testID?: string;
  fill?: boolean;
  kind?: ScreenMotionKind;
}) {
  const a = useAnimatedValue(1);
  const motion = useMotion();
  const previous = useRef(identity);
  const [moving, setMoving] = useState<number|null>(null);
  const {prefs}=useContext(UiContext);
  const bar=barTabs(parseTabs(prefs.navTabs,prefs.privateProfit),prefs.navPlus).map(([id])=>id).join(",");
  const { width, height } = useWindowDimensions();
  const { duration, distance, opacity } = screenMotion[kind];
  useLayoutEffect(() => {
    const order=bar.split(",");
    const origin=order.indexOf(previous.current),destination=order.indexOf(identity);
    const changed = previous.current !== identity;
    previous.current = identity;
    a.stopAnimation();
    if (!motion || !changed) {
      a.setValue(1);
      setMoving(null);
      return;
    }
    let live = true;
    const settle = () => {
      if (!live) return;
      a.stopAnimation();
      a.setValue(1);
      setMoving(null);
    };
    // Destinations on the RTL bar follow the actual order picked by this captain.
    const delta=kind==="fade" && origin>=0 && destination>=0 ? Math.sign(origin-destination)*18 : distance;
    setMoving(delta);
    a.setValue(0);
    const run = Animated.timing(a, {
      toValue: 1,
      duration,
      easing: ease.out,
      useNativeDriver: Platform.OS !== "web",
      isInteraction: false,
    });
    // Native transitions can be interrupted by backgrounding or rapid navigation. A starting offset is temporary.
    const deadline = setTimeout(settle, duration + 120);
    const appState = AppState.addEventListener("change", settle);
    run.start(({ finished }) => { if (finished) settle(); });
    return () => {
      live = false;
      clearTimeout(deadline);
      appState.remove();
      run.stop();
      a.setValue(1);
    };
  }, [identity, motion, a, duration, width, height, bar, kind, distance]);
  return (
    <Animated.View
      testID={testID}
      style={{
        flex: fill ? 1 : undefined,
        minWidth: 0,
        alignSelf: "stretch",
        ...(motion && moving!==null && {
          opacity: a.interpolate({ inputRange: [0, 1], outputRange: [opacity, 1] }),
          ...(moving !== 0 && { transform: [
            { translateX: a.interpolate({ inputRange: [0, 1], outputRange: [moving, 0] }) },
            { scale: a.interpolate({ inputRange: [0, 1], outputRange: [kind==="back"?1.009:.991, 1] }) },
          ] }),
        }),
      }}
    >
      {children}
    </Animated.View>
  );
}
export interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}
const sheetFrame = LinearTransition.duration(200).easing(EASE_IN_OUT);
export function Sheet({
  title,
  ownFrame = false,
  children,
  onClose,
  closeDisabled = false,
  anchor,
  footer,
  closeRef,
  holdClose,
  testID,
  holdHeight = false,
  steady = false,
  edge = false,
  outlineClose = false,
  closeLabel = "إغلاق",
  headerTools,
  scrollRef,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  closeDisabled?: boolean;
  /** What the close button is called where «إغلاق» would mean something else. */
  closeLabel?: string;
  anchor?: Anchor;
  /** Receives the sheet's animated close (skipping `holdClose`), for a parent that closes it after a save. */
  closeRef?: React.MutableRefObject<(() => void) | null>;
  /** Asked before the scrim, the close button or escape closes the sheet; true keeps it open (changes not applied). */
  holdClose?: () => boolean;
  testID?: string;
  /** Keeps the height the sheet had when this turned on (a review): taking a row back never shrinks it, so the footer
   *  stays put and only the rows glide. It can still grow. */
  holdHeight?: boolean;
  /** No layout glide: the frame and its parts take a new size at once. For a sheet that holds its height and fades the
   *  content that changes (the web draws a gliding frame by scaling its content, which distorts it for a few frames). */
  steady?: boolean;
  /** A full scrolling task supplies its own header, scroller and action bar. */
  ownFrame?: boolean;
  /** Compact, edge-to-edge sheet used by the customer confirmation shortcuts. */
  edge?: boolean | "details";
  outlineClose?: boolean;
  headerTools?: React.ReactNode;
  /** The scrolling body, for a sheet that brings a section into view. */
  scrollRef?: React.Ref<any>;
  /** Actions that stay in view under the scrolling content, so a long sheet never hides its main button. */
  footer?: React.ReactNode;
}) {
  const { s,colors } = useTheme();
  const motion = useMotion();
  const closing = useRef(false);
  const animateOnMount = useRef(!motion ? 0 : anchor ? motionDuration.feedback : edge==="details" ? motionDuration.enter : 260);
  const { height, width } = useWindowDimensions(),
    insets = useSafeAreaInsets(),
    { blurTarget } = useContext(UiContext),
    a = useAnimatedValue(motion ? 0 : 1);
  const [availableHeight, setAvailableHeight] = useState(height);
  // While the keyboard opens, is open or has just closed, the frame follows it at once (no 200ms ease behind it).
  const keyboardHold = useKeyboardHold();
  const [held, setHeld] = useState<number | null>(null);
  // The height is kept only while asked (the review step); leaving it lets the sheet size to its content again.
  if (!holdHeight && held != null) setHeld(null);
  const [visibleHeight, setVisibleHeight] = useState<number | null>(null);
  useEffect(()=>{
    if(Platform.OS!=="web"||typeof window==="undefined")return;
    const viewport=window.visualViewport;
    if(!viewport)return;
    // Keep an active input inside the scrollable body. The sheet header and submit bar stay in place.
    let pending = 0, afterLayout=0;
    const reveal = () => {
      const field=document.activeElement;
      if(!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement))return;
      for(let body=field.parentElement;body;body=body.parentElement){
        if(!/scroll|auto/.test(window.getComputedStyle(body).overflowY)||body.clientHeight>=body.scrollHeight)continue;
        const frame=body.getBoundingClientRect(),box=field.getBoundingClientRect();
        if(box.bottom>frame.bottom-12 || box.top<frame.top+12){
          body.scrollTop+=box.top-frame.top-Math.max(8,(frame.height-box.height)/2);
        }
        break;
      }
    };
    const follow=()=>{
      window.clearTimeout(pending);
      window.clearTimeout(afterLayout);
      pending=window.setTimeout(reveal,90);
      // Re-check the active control after the animated layout settles.
      afterLayout=window.setTimeout(reveal,345);
    };
    const resize=()=>{setVisibleHeight(viewport.scale===1?Math.round(viewport.height+viewport.offsetTop):null);follow()};
    resize();
    document.addEventListener("focusin",follow);
    window.addEventListener("resize",follow);
    viewport.addEventListener("resize",resize);
    viewport.addEventListener("scroll",resize);
    return ()=>{
      document.removeEventListener("focusin",follow);
      window.removeEventListener("resize",follow);
      window.clearTimeout(pending);
      window.clearTimeout(afterLayout);
      viewport.removeEventListener("resize",resize);
      viewport.removeEventListener("scroll",resize);
    };
  },[]);
  const keyboardInset=visibleHeight===null?0:Math.max(0,height-visibleHeight);
  const frame = motion && !keyboardHold && !steady && !keyboardInset ? sheetFrame : undefined;
  const panelWidth = Math.min(
    width - insets.left - insets.right - (edge ? 0 : 24),
    edge ? 480 : anchor ? 480 : 760,
  );
  const narrowDetail = edge === "details" && panelWidth < 355;
  const top = anchor
    ? Math.min(
        Math.max(insets.top + 12, anchor.y + anchor.height + 8),
        Math.max(insets.top + 12, availableHeight - 240 - insets.bottom - 12),
      )
    : insets.top + 12;
  const panelHeight = Math.max(
    120,
    Math.min(
      anchor ? 640 : edge==="details"?height:edge ? Math.min(780, height * .90) : height * 0.88,
      Math.min(availableHeight,height-keyboardInset) - (edge==="details"?insets.top:top + insets.bottom + 12),
    ),
  );
  // A sheet taken away while it closes says nothing more: its parent may already show another.
  const leaving = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => leaving.current?.(), []);
  useLayoutEffect(() => {
    if (animateOnMount.current) {
      // The sheet ends whole even if its animation never reports, unless it is already closing.
      return landRun(Animated.timing(a, {
        toValue: 1,
        duration: animateOnMount.current,
        easing: ease.out,
        useNativeDriver: Platform.OS !== "web",
        isInteraction: false,
      }), () => { if (!closing.current) a.setValue(1); }, animateOnMount.current);
    }
    return () => a.stopAnimation();
  }, [a]);
  const closeNow = () => {
    if (closeDisabled || closing.current) return;
    closing.current = true;
    if (!motion) {
      onClose();
      return;
    }
    leaving.current = landRun(Animated.timing(a, {
      toValue: 0,
      duration: motionDuration.feedback,
      easing: ease.out,
      useNativeDriver: Platform.OS !== "web",
      isInteraction: false,
    }), onClose, motionDuration.feedback);
  };
  const close = () => {
    if (holdClose?.()) return;
    closeNow();
  };
  const latestClose = useRef(closeNow);
  useEffect(() => { latestClose.current = closeNow; });
  useEffect(() => {
    if (!closeRef) return;
    closeRef.current = () => latestClose.current();
    return () => { closeRef.current = null; };
  }, [closeRef]);
  const left = anchor
    ? Math.min(
        width - insets.right - 12 - panelWidth,
        Math.max(
          insets.left + 12,
          anchor.x + anchor.width / 2 - panelWidth / 2,
        ),
      )
    : (width - panelWidth) / 2;
  const body = ownFrame ? <View style={{height: panelHeight,paddingBottom:insets.bottom}}>{children}</View> : (
    <>
          <View style={[s.sheetHeading,edge&&{paddingTop:13,paddingBottom:8,paddingHorizontal:0,marginHorizontal:16},edge==="details"&&{paddingTop:narrowDetail?1:5,paddingBottom:narrowDetail?1:5,backgroundColor:colors.bg,marginHorizontal:0,paddingHorizontal:narrowDetail?4:7,gap:5}]}>
              {edge===true && <View style={{position:"absolute",top:5,left:"50%",marginLeft:-18,width:36,height:4,borderRadius:2,backgroundColor:colors.muted,opacity:.55}}/>}
              {edge!=="details"&&<Text style={{ fontWeight: "700", fontSize: 18, flex: 1 }}>{title}</Text>}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={closeLabel}
                accessibilityState={{ disabled: closeDisabled }}
                disabled={closeDisabled}
                onPress={close}
                style={[s.iconButton,edge==="details"&&{borderWidth:0,backgroundColor:"transparent"},edge===true&&{borderRadius:24,borderWidth:0,backgroundColor:colors.soft},outlineClose&&{borderWidth:2,borderColor:colors.primary}]}
              >
                <Icon name={edge==="details"?"back":"x"} />
              </Pressable>
              {edge==="details"&&<>
                <Text numberOfLines={2} style={{fontWeight:"700",fontSize:narrowDetail?16:18,flex:1}}>{title}</Text>
                {headerTools}
              </>}
            </View>
            {/* The list and the footer carry their own moves over the same 200ms as the frame, so when the sheet changes
                height only its top edge glides: the footer never lurches and the list's foot never clips. */}
            <Reanimated.ScrollView
              ref={scrollRef}
              layout={frame}
              style={{ flexGrow: edge==="details"||held != null ? 1 : 0, flexShrink: 1 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS==="web"?"none":"on-drag"}
              contentContainerStyle={{ padding: narrowDetail?9:edge==="details"?13:16, paddingTop:narrowDetail?6:edge==="details"?10:edge?13:16, paddingBottom: edge?16+insets.bottom:30, gap: 12 }}
            >
              {children}
            </Reanimated.ScrollView>
            {footer && <Reanimated.View layout={frame} style={[s.sheetFooter,edge==="details"&&{backgroundColor:colors.bg,paddingBottom:(narrowDetail?6:10)+insets.bottom,paddingHorizontal:narrowDetail?9:13,paddingTop:narrowDetail?6:10}]}>{footer}</Reanimated.View>}
      </>
  );
  const dx = anchor ? Math.max(-28, Math.min(28, anchor.x + anchor.width / 2 - (left + panelWidth / 2))) : 0;
  const dy = anchor ? -18 : 48;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      accessibilityViewIsModal
      onAccessibilityEscape={close}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: motion ? a : 1 }]}
      >
        {(Platform.OS !== "android" || blurTarget) && (
          <BlurView
            blurTarget={blurTarget ?? undefined}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={24}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        )}
        <Pressable
          onPress={close}
          disabled={closeDisabled}
          accessibilityLabel="إغلاق النافذة"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: "rgba(15,23,42,.22)" },
          ]}
        />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        onLayout={(event) =>
          setAvailableHeight(event.nativeEvent.layout.height)
        }
        style={[
          StyleSheet.absoluteFill,
          {
            bottom:keyboardInset,
            justifyContent: anchor ? "flex-start" : "flex-end",
            alignItems: anchor ? "flex-start" : "center",
            paddingTop: top,
            paddingHorizontal: edge?0:12,
            paddingBottom: edge?0:insets.bottom + 12,
          },
        ]}
        pointerEvents="box-none"
      >
        {anchor ? (
          <Animated.View
            testID={testID ?? "sheet-panel"}
            style={[
              s.sheet,
              {
                flexShrink: 1,
                width: panelWidth,
                maxHeight: panelHeight,
                height: panelHeight,
                marginLeft: left - 12,
                opacity: motion ? a : 1,
                transform: [
                  { translateX: motion ? a.interpolate({ inputRange: [0, 1], outputRange: [dx, 0] }) : 0 },
                  { translateY: motion ? a.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) : 0 },
                  { scale: motion ? a.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) : 1 },
                ],
              },
            ]}
          >
            {body}
          </Animated.View>
        ) : (
          // A bottom sheet changes height (a review row undone, the footer swapping to a question): its frame carries
          // the change over 200ms (ease in-out), so the top edge glides instead of jumping. The entrance plays on a
          // wrapper that fills the space and never resizes; the panel's colour runs on below its content, clipped by the
          // rounded frame, so no gap opens while the frame shrinks. The frame follows the keyboard at once.
          <Animated.View
            pointerEvents="box-none"
            style={{
              flex: 1,
              width: panelWidth,
              justifyContent: "flex-end",
              opacity: motion ? a : 1,
              transform: [
                edge==="details" ? {translateX: motion ? a.interpolate({inputRange:[0,1],outputRange:[-28,0]}):0} :
                { translateY: motion ? a.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) : 0 },
              ],
            }}
          >
            <Reanimated.View
              testID={testID ?? "sheet-panel"}
              layout={frame}
              onLayout={(event) => { if (holdHeight && held == null) setHeld(event.nativeEvent.layout.height); }}
              style={[s.sheet, edge&&{borderBottomLeftRadius:0,borderBottomRightRadius:0},edge==="details"&&{borderRadius:0,backgroundColor:colors.bg,minHeight:panelHeight}, { flexShrink: 1, maxHeight: panelHeight }, held != null && !keyboardHold && { minHeight: Math.min(held, panelHeight) }]}
            >
              <View style={{ flexShrink: 1, flexGrow: edge==="details"||held != null ? 1 : 0, backgroundColor: edge==="details"?colors.bg:s.sheet.backgroundColor }}>
                {/* On web a non-animated sheet must not create an invisible scroll range behind its keyboard focus. */}
                {Platform.OS !== "web" && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "100%", height: 480, backgroundColor: s.sheet.backgroundColor }} />}
                {body}
              </View>
            </Reanimated.View>
          </Animated.View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
// Type scale 1.25 (Design Motion): 16 body, 20 heading, 25 page title, 31 display; labels 12-13. Two weights.
// Spacing on an 8-point grid; cards 24 radius outside, 16 inside (nested radius = outer - padding).
const createStyles = (colors: Palette) =>
  StyleSheet.create({
    text: {
      fontSize: 16,
      lineHeight: 25,
      color: colors.text,
      textAlign: "right",
      writingDirection: "rtl",
      flexShrink: 1,
      minWidth: 0,
    },
    row: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    button: {
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 14,
      flexDirection: "row-reverse",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    buttonText: {
      fontSize: 15,
      lineHeight: 25,
      fontWeight: "700",
      textAlign: "center",
      flexShrink: 1,
    },
    hero: {
      padding: 24,
      borderRadius: 24,
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 12,
    },
    input: {
      backgroundColor: colors.bg,
      borderColor: colors.field,
      borderWidth: 1,
      borderRadius: 14,
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 15,
      fontFamily: family("Arabic"),
      textAlign: "right",
      color: colors.text,
    },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 21 },
    heading: { fontSize: 20, lineHeight: 30, fontWeight: "700" },
    pageTitle: { fontSize: 20, lineHeight: 32, fontWeight: "700" },
    sheet: {
      backgroundColor: colors.bg,
      borderRadius: 24,
      overflow: "hidden",
      shadowColor: colors.shadow,
      shadowRadius: 25,
      shadowOpacity: 0.22,
      elevation: 20,
    },
    sheetFooter: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 14,
      borderTopWidth: 1,
      borderColor: colors.hair,
      gap: 10,
    },
    sheetHeading: {
      padding: 16,
      borderBottomWidth: 1,
      borderColor: colors.hair,
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 10,
    },
    iconButton: {
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 16,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chip: {
      minHeight: 44,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 22,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 8,
    },
    content: { paddingHorizontal: 12, paddingTop: 4, gap: 10, paddingBottom: 32 },
    notice: {
      borderRadius: 14,
      padding: 12,
      gap: 4,
      backgroundColor: colors.warningFill,
      borderWidth: 1,
      borderColor: colors.border,
    },
    hr: { height: 1, backgroundColor: colors.hair, marginVertical: 8 },
  });

export const themes = {
  cedar: { colors: palettes.cedar, s: createStyles(palettes.cedar) },
  coast: { colors: palettes.coast, s: createStyles(palettes.coast) },
  sun: { colors: palettes.sun, s: createStyles(palettes.sun) },
  night: { colors: palettes.night, s: createStyles(palettes.night) },
};

/** True while the keyboard opens, is open, or closed less than 400ms ago: layout eases are skipped so frames follow the
 *  keyboard at once instead of gliding 200ms behind it. On iOS the review's held height is also released while typing,
 *  because the padding-behaviour keyboard view does not shrink the sheet's available height. */
export function useKeyboardHold() {
  const [hold, setHold] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = () => { clearTimeout(timer); setHold(true); };
    const release = () => { on(); timer = setTimeout(() => setHold(false), 400); };
    const subs = [Keyboard.addListener("keyboardWillShow", on), Keyboard.addListener("keyboardDidShow", on),
      Keyboard.addListener("keyboardWillHide", on), Keyboard.addListener("keyboardDidHide", release)];
    return () => { clearTimeout(timer); subs.forEach((sub) => sub.remove()); };
  }, []);
  return hold;
}
