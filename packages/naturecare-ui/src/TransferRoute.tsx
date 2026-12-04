// A transfer between two of her own accounts, read top to bottom: «من» above, «إلى» below, and a line between them that
// carries the direction. Switching the direction makes the two account cards trade places (they cross once over
// duration.screen) while the switch turns half a round; the fixed «من» and «إلى» slots never move, so the meaning of a
// place stays put. While the parent is sending, three dots travel along the line toward the destination (a loop that
// stands for waiting only, stopped off screen by `active`), and once the server confirmed, the destination shows a check.
// Reduced motion: the cards change places at once, the dots stand still and the check is simply there.
// Nothing here shows money: the parent passes the texts it got from the server.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { StateGlyph } from "./StateGlyph";
import { T, rtlRow, touch } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export type TransferAccount = { key: string; title: string; caption: string; value: string; icon?: (color: string) => ReactNode };
export type TransferRouteProps = {
  /** The two accounts in a fixed order; `reversed` says the second one is the source. */
  accounts: [TransferAccount, TransferAccount];
  reversed: boolean;
  /** Offered when the direction can change (not while sending or after the result). */
  onSwap?: () => void;
  swapLabel?: string;
  /** The parent is waiting for the server's answer. */
  busy?: boolean;
  /** The server confirmed: the destination carries a check. */
  done?: boolean;
  /** False while the screen is covered or the app is in the background: the waiting loop stops. */
  active?: boolean;
  testID?: string;
};

const GAP = 44;

export function TransferRoute({ accounts, reversed, onSwap, swapLabel = "عكس اتجاه التحويل", busy = false, done = false, active = true, testID }: TransferRouteProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [height, setHeight] = useState(0);
  const place = useRef(new Animated.Value(reversed ? 1 : 0)).current;
  const turn = useRef(new Animated.Value(reversed ? 1 : 0)).current;
  const flow = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const to = reversed ? 1 : 0;
    if (reduced) { place.setValue(to); turn.setValue(to); return; }
    // The cards and the switch are one gesture: same start, same curve.
    const run = Animated.parallel([
      Animated.timing(place, { toValue: to, duration: duration.screen, easing: ease.inOut, useNativeDriver: native }),
      Animated.timing(turn, { toValue: to, duration: duration.screen, easing: ease.inOut, useNativeDriver: native }),
    ]);
    run.start();
    return () => run.stop();
  }, [reversed, reduced, place, turn]);
  useEffect(() => {
    if (!busy || !active || reduced) { flow.stopAnimation(); flow.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(flow, { toValue: 1, duration: duration.brand, easing: ease.inOut, useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [busy, active, reduced, flow]);
  const offset = height + GAP;
  const [first, second] = accounts;
  const source = reversed ? second : first, destination = reversed ? first : second;
  const card = (account: TransferAccount, isDestination: boolean) => (
    <View style={{ borderRadius: theme.radius.md, borderWidth: 1, borderColor: isDestination && done ? theme.success : theme.line, backgroundColor: theme.surface,
      paddingHorizontal: 14, paddingVertical: 12, gap: 2 }}>
      <View style={[rtlRow, { gap: 10 }]}>
        {!!account.icon && <View style={{ width: 36, height: 36, borderRadius: theme.radius.sm, backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center" }}>{account.icon(theme.brand)}</View>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={15} bold numberOfLines={1}>{account.title}</T>
          <T size={12} color={theme.inkSoft} numberOfLines={1}>{account.caption}</T>
        </View>
        {isDestination && done && <StateGlyph meaning="done" size={24} />}
      </View>
      <T size={17} bold style={{ writingDirection: "rtl" }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{account.value}</T>
    </View>
  );
  const dot = (index: number) => {
    const start = index / 3;
    const y = flow.interpolate({ inputRange: [0, 1], outputRange: [-GAP / 2 + 6, GAP / 2 - 6] });
    const opacity = flow.interpolate({ inputRange: [0, Math.max(0.01, start), Math.min(0.99, start + 0.3), 1], outputRange: [0.25, 0.25, 1, 0.25] });
    return <Animated.View key={index} style={{ position: "absolute", width: 5, height: 5, borderRadius: 3, backgroundColor: theme.brand, opacity: busy && !reduced ? opacity : 0.35,
      transform: [{ translateY: busy && !reduced ? Animated.add(y, (index - 1) * 9) : (index - 1) * 11 }] }} />;
  };
  return (
    <View testID={testID} accessible={!onSwap} accessibilityLabel={`التحويل من ${source.title}، ${source.value}، إلى ${destination.title}، ${destination.value}`} style={{ gap: 0 }}>
      <View style={[rtlRow, { gap: 8, marginBottom: 4 }]}><T size={12} bold color={theme.inkSoft}>من</T></View>
      <Animated.View onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        style={{ zIndex: reversed ? 0 : 1, transform: [{ translateY: place.interpolate({ inputRange: [0, 1], outputRange: [0, offset] }) }] }}>
        {card(first, reversed)}
      </Animated.View>
      <View style={{ height: GAP, alignItems: "center", justifyContent: "center" }}>
        <View style={{ position: "absolute", right: 0, bottom: 2 }}><T size={12} bold color={theme.inkSoft}>إلى</T></View>
        {onSwap && !busy && !done ? (
          <Pressable testID={testID ? testID + "-swap" : undefined} accessibilityRole="button" accessibilityLabel={swapLabel}
            accessibilityHint={`الاتجاه الحالي: من ${source.title} إلى ${destination.title}`} onPress={onSwap} hitSlop={6}
            onPressIn={() => { if (!reduced) Animated.timing(press, { toValue: 0.95, duration: duration.press, useNativeDriver: native }).start(); }}
            onPressOut={() => { Animated.timing(press, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start(); }}
            style={{ width: touch, height: touch, alignItems: "center", justifyContent: "center" }}>
            <Animated.View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.gold, alignItems: "center", justifyContent: "center",
              transform: [{ scale: press }, { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
              <Svg width={20} height={20} viewBox="0 0 24 24">
                <Path d="M8 4 V19 M8 19 L4.5 15.5 M8 19 L11.5 15.5 M16 20 V5 M16 5 L12.5 8.5 M16 5 L19.5 8.5" stroke={theme.onGold ?? "#14301f"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </Animated.View>
          </Pressable>
        ) : (
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 12, height: GAP, alignItems: "center", justifyContent: "center" }}>
            {[0, 1, 2].map(dot)}
          </View>
        )}
      </View>
      <Animated.View style={{ zIndex: reversed ? 1 : 0, transform: [{ translateY: place.interpolate({ inputRange: [0, 1], outputRange: [0, -offset] }) }] }}>
        {card(second, !reversed)}
      </Animated.View>
    </View>
  );
}
