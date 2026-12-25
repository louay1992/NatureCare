// The app's one bar, within the thumb's reach: الرئيسية، الأقسام، السلة، طلباتي، حسابي. It stays through those five and
// gives way on a page with an action of its own (a product, the checkout, an order, the conversation). The cart is a tab
// like the others and says how many pieces it holds; the petal of an add lands on it. Tapping the tab she is on goes to
// the top of its page. It steps down out of the way of a page with its own action and comes back up as she returns; it
// never moves between the tabs.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleUserRound, ClipboardList, House, LayoutGrid, ShoppingBag } from "lucide-react-native";
import { CountBadge } from "@naturecare/ui/src/CountBadge";
import { ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { useWebKeyboard } from "@naturecare/ui/src/webKeyboard";
import { piecesText } from "./format";
import { BAR, motion, type ViewNode } from "./identity";
import { useLandedCount, usePetal } from "./Petal";
import type { Tab } from "./route";
import { PressIcon, T } from "./ui";

const TABS: { key: Tab; label: string; icon: typeof House }[] = [
  { key: "home", label: "الرئيسية", icon: House }, { key: "sections", label: "الأقسام", icon: LayoutGrid }, { key: "cart", label: "السلة", icon: ShoppingBag },
  { key: "orders", label: "طلباتي", icon: ClipboardList }, { key: "account", label: "حسابي", icon: CircleUserRound },
];

export function BottomBar({ tab, open, count, news = 0 }: { /** Null: the page has an action of its own at the bottom. */ tab: Tab | null; open: (tab: Tab) => void; count: number;
  /** Messages from the seller she has not read: on «حسابي», where the conversation is. */ news?: number }) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const { open: typing } = useWebKeyboard();
  const { bag } = usePetal();
  const mark = useRef<ViewNode>(null);
  const shown = useLandedCount(count);
  const reduced = useReduceMotion();
  const here = tab != null;
  // The last tab stays lit while the bar goes down.
  const [lit, setLit] = useState(tab);
  if (tab && tab !== lit) setLit(tab);
  const [down] = useState(() => new Animated.Value(here ? 0 : 1));
  useEffect(() => {
    const to = here ? 0 : 1;
    if (reduced) { down.setValue(to); return; }
    return landRun(Animated.timing(down, { toValue: to, duration: motion.state, easing: ease.out, useNativeDriver: native }), () => down.setValue(to), motion.state);
  }, [here, reduced, down]);
  useEffect(() => (here ? bag(mark) : undefined), [bag, here]);
  // While she types, the keyboard has the bottom of the screen; the bar would only cover what she looks for.
  if (typing) return null;
  return (
    <Animated.View accessibilityRole={"tablist" as never} accessibilityLabel="التنقل" testID="bottom-bar" pointerEvents={here ? "auto" : "none"} aria-hidden={!here}
      {...(here ? {} : { inert: true } as object)}
      style={[{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 20, paddingBottom: insets.bottom, backgroundColor: theme.surface, borderTopWidth: 1, borderTopColor: theme.line },
        { transform: [{ translateY: down.interpolate({ inputRange: [0, 1], outputRange: [0, BAR + 40] }) }] }]}>
      <View style={{ flexDirection: "row-reverse", height: BAR, width: "100%", maxWidth: 640, alignSelf: "center" }}>
        {TABS.map(({ key, label, icon: Icon }) => {
          const on = lit === key, color = on ? theme.brand : theme.inkSoft;
          return (
            <Pressable key={key} onPress={() => open(key)} accessibilityRole={"tab" as never} accessibilityState={{ selected: on }} testID={`tab-${key}`}
              accessibilityLabel={key === "cart" ? (count ? `السلة، ${piecesText(count)}` : "السلة فارغة") : key === "account" && news ? `${label}، رسائل جديدة` : label}
              style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }}>
              {({ pressed }) => <>
              {/* The chosen tab carries the leaf's edge: a short green stem on the bar's top line. */}
              {on && <View style={{ position: "absolute", top: -1, width: 28, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: theme.brand }} />}
              <View ref={key === "cart" ? mark : undefined}>
                <PressIcon pressed={pressed}><Icon size={23} color={color} strokeWidth={on ? 2.4 : 1.9} /></PressIcon>
                {key === "cart" && <CountBadge count={shown} numerals="arabic" testID="tab-cart-count" style={{ top: -8, left: -12, minWidth: 20, height: 20, borderRadius: 10 }} />}
                {key === "account" && <CountBadge count={news} numerals="arabic" testID="tab-account-news" style={{ top: -8, left: -12, minWidth: 20, height: 20, borderRadius: 10 }} />}
              </View>
              <T size={12} bold={on} color={color} numberOfLines={1} fixed>{label}</T>
              </>}
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}
