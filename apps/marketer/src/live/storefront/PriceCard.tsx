// The product page's price card (owner's brief, 7 December 2026): what she will ask the customer for one piece, first
// and at a glance. «سعر المنتج + ربحك = سعر الزبون» in one row read right to left (the kit's PriceEquation), with her
// profit typed in the middle of the equation itself; the customer's price rolls like a fuel pump's counter as she types.
// Under the row: the cap (a short line), the reason when the amount cannot be used, «ساعدني» and her saved profit as
// secondary actions beside the field, and the actions that save the profit for her next orders.
//
// The figures are the cart's and the review's (priceEquation.ts over linePreview): the action bar, the cart and the
// review read the same value. The rolling is display only: the add reads the exact amount from the purchase's state.
import React, { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, TextInput, View } from "react-native";
import { ChevronDown, Sparkles } from "lucide-react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { PriceEquation } from "@naturecare/ui/src/PriceEquation";
import { Chip, Txt } from "../../design/kit";
import { usePalette, themedStyles, useCorners, useTextScale } from "../../design/Theme";
import { formatAmount, formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { MotionIcon } from "../../design/MotionIcon";
import { StateReveal } from "../../design/StateReveal";
import { ease, motionDuration, ReduceMotion } from "../../design/motion";
import type { Product } from "../model";
import { profitChoices } from "./pricing";
import { liveOffer } from "./offers";
import { equationLabel, priceEquation } from "./priceEquation";
import { rtlRow } from "./controls";
import { pieces } from "./stockWords";

export type PriceCardProps = {
  product: Product;
  qty: number;
  /** The profit as typed (the purchase's state). */
  value: string;
  onChange: (value: string) => void;
  /** The screen's line preview (linePreview), so a bundle's piece uses the regular price. */
  preview: { unit?: number; profit?: number; total?: number; problem?: string };
  remembered?: number;
  hideAmounts: boolean;
  /** Why the field starts lower than her saved profit (an offer's lower cap). */
  note?: string;
  /** A bundle's paid piece: the customer's label says so. */
  bundle?: boolean;
  /** Under the helpers: saving the profit for her next orders. */
  footer?: ReactNode;
  /** The quantity is above the order's limit: the price stays, the reason is the quantity's. */
  quantityInvalid?: boolean;
};

export function PriceCard({ product, qty, value, onChange, preview, remembered, hideAmounts, note, bundle, footer, quantityInvalid }: PriceCardProps) {
  const colors = usePalette();
  const styles = useStyles();
  const offer = liveOffer(product);
  const deal = !!offer;
  const regular = offer?.regular ?? undefined;
  const equation = priceEquation(product, qty, value, preview.unit != null ? preview : undefined);
  const card = useRef<React.ComponentRef<typeof View>>(null);
  const [helping, setHelping] = useState(false);
  const [picked, setPicked] = useState("");
  const choices = profitChoices(product.max_profit, remembered);
  const problem = quantityInvalid ? "" : equation.problem;

  // A screen reader hears the new customer's price once, after her typing has settled (not on every key).
  const typed = useRef(false);
  useEffect(() => {
    if (!typed.current) return;
    const unit = equation.unit;
    const timer = setTimeout(() => {
      AccessibilityInfo.announceForAccessibility(unit == null ? "سعر الزبون غير متاح حتى يصح الربح" : `سعر الزبون ${formatMoney(unit)} للقطعة`);
    }, 900);
    return () => clearTimeout(timer);
  }, [equation.unit]);
  const change = (text: string) => { typed.current = true; setPicked(""); onChange(text); };
  const arrow = useAnimatedStyle(() => ({ transform: [{ rotate: withTiming(helping ? "180deg" : "0deg", {
    duration: motionDuration.feedback, easing: ease, reduceMotion: ReduceMotion.System,
  }) }] }), [helping]);

  return (
    <View ref={card} collapsable={false} style={styles.card} testID="price-card">
      <PriceEquation testID="price-equation" base={equation.base} customer={equation.unit} accessibilityLabel={equationLabel(equation)}
        labels={{ base: "سعر المنتج", profit: "ربحك", customer: "سعر الزبون", customerNote: bundle ? "للقطعة المدفوعة" : "للقطعة" }}
        baseNote={deal && regular != null && equation.base === product.price
          ? <Txt kind="caption" tone="faint" style={styles.struck} numberOfLines={1} accessibilityLabel={`بدل ${formatMoney(regular)}`}
              testID="product-offer-price">{formatAmount(regular)}</Txt>
          : "قبل ربحك"}
        profit={<ProfitBox value={value} onChange={change} invalid={!!problem} cardRef={card} max={product.max_profit} hideAmounts={hideAmounts} />} />
      {/* The reason next to the field, read as soon as it appears; the add waits until the amount is valid. */}
      {!!problem && <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" testID="profit-problem" style={styles.center}>{problem}</Txt>}
      {!!note && !hideAmounts && <Txt kind="caption" tone="warning" testID="profit-clamped" accessibilityLiveRegion="polite" style={styles.center}>{note}</Txt>}
      <View style={styles.helpers}>
        {!hideAmounts && (
          <Txt kind="caption" tone="soft" style={styles.cap} testID="profit-cap">
            {deal ? "سقف ربحك بسعر العرض " : "سقف ربحك "}<Txt kind="caption" tone="success" style={styles.bold}>{formatMoney(product.max_profit)}</Txt>
          </Txt>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="ساعدني بالاختيار" accessibilityState={{ expanded: helping }} aria-expanded={helping} onPress={() => setHelping(!helping)}
          style={({ pressed }) => [styles.toggle, pressed && styles.pressed]} testID="profit-help">
          {({ pressed }) => <><MotionIcon icon={Sparkles} size={15} color={colors.brand} pressed={pressed} selected={helping} />
            <Txt kind="caption" tone="brand" style={styles.bold}>ساعدني</Txt>
            <Animated.View accessible={false} pointerEvents="none" style={arrow}>
              <MotionIcon icon={ChevronDown} size={15} color={colors.brand} pressed={pressed} selected={helping} />
            </Animated.View></>}
        </Pressable>
      </View>
      {helping && (
        <StateReveal>
          <View style={styles.choices}>
            {choices.map((choice) => (
              <Chip key={choice.key} title={choice.label} disabled={choice.disabled}
                active={picked === choice.key && equation.profit === choice.amount && !choice.disabled}
                onPress={() => { setPicked(choice.key); change(String(choice.amount)); }} />
            ))}
          </View>
          {remembered != null && remembered > product.max_profit && (
            <Txt kind="caption" tone="warning">{deal ? "ربحك المحفوظ أعلى من سقف العرض." : "ربحك المحفوظ أعلى من السقف الحالي."}</Txt>
          )}
        </StateReveal>
      )}
      {equation.total != null && qty > 0 && (
        <View style={styles.earning}>
          <Txt kind="small" tone="soft">ربحك الكلي (تقدير){qty > 1 ? ` · ${pieces(qty)}` : ""}</Txt>
          <Txt kind="small" tone="success" style={styles.bold} testID="profit-total">{hideAmounts ? "••••" : formatMoney((equation.profit ?? 0) * qty)}</Txt>
        </View>
      )}
      {footer}
    </View>
  );
}

/** Her profit for one piece, typed inside the equation. Decimal keypad, read left to right; the page keeps the whole
 *  card (the field and the customer's price) above the keyboard while she types. */
function ProfitBox({ value, onChange, invalid, cardRef, max, hideAmounts }: {
  value: string; onChange: (text: string) => void; invalid: boolean; cardRef: React.RefObject<React.ComponentRef<typeof View> | null>; max: number; hideAmounts: boolean;
}) {
  const colors = usePalette();
  const corners = useCorners();
  const textScale = useTextScale();
  const reveal = useContext(KeyboardFocus);
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (invalid && focus) reveal(cardRef); }, [invalid, focus, reveal, cardRef]);
  return (
    <View style={[boxStyles.box, { borderRadius: corners.sm, borderColor: invalid ? colors.danger : focus ? colors.brand : colors.fieldLine, backgroundColor: colors.surface }]}>
      <TextInput value={value} onChangeText={onChange} keyboardType="decimal-pad" maxLength={14} selectTextOnFocus
        accessibilityLabel="ربحك لكل قطعة (ل.س)" accessibilityHint={hideAmounts ? undefined : `حتى ${formatMoney(max)}`}
        placeholder="—" placeholderTextColor={colors.inkFaint} maxFontSizeMultiplier={1.3} testID="profit-input"
        onFocus={() => { setFocus(true); reveal(cardRef); }} onBlur={() => setFocus(false)}
        style={[boxStyles.input, { color: colors.success, fontSize: Math.round(18 * Math.min(textScale, 1.2)) }]} />
    </View>
  );
}

const boxStyles = StyleSheet.create({
  box: { alignSelf: "stretch", borderWidth: 2, minHeight: touch, justifyContent: "center", marginHorizontal: 2 },
  input: { textAlign: "center", writingDirection: "ltr", fontFamily: font.bold, paddingVertical: 6, paddingHorizontal: 4, outlineWidth: 0, fontVariant: ["tabular-nums"] },
});

const useStyles = themedStyles((color) => StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: space.md, backgroundColor: color.surface, gap: space.sm },
  center: { textAlign: "center" },
  struck: { textDecorationLine: "line-through", textAlign: "center" },
  helpers: { ...rtlRow, justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" },
  cap: { flexShrink: 1 },
  bold: { fontFamily: font.bold },
  toggle: { ...rtlRow, minHeight: touch, gap: space.xs, paddingHorizontal: space.md, backgroundColor: color.brandSoft, borderRadius: radius.pill },
  pressed: { opacity: 0.72 },
  choices: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  earning: { ...rtlRow, justifyContent: "space-between", gap: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
}));
