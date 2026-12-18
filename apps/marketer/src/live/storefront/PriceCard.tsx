// The product page's price card (owner's brief, 7 December 2026): what she will ask the customer for one piece, first
// and at a glance. «سعر المنتج + ربحك = سعر الزبون» in one row read right to left (the kit's PriceEquation), with her
// profit typed in the middle of the equation itself; the customer's price rolls like a fuel pump's counter as she types.
// Under the row: the cap (a short line), the reason when the amount cannot be used, «ساعدني» and her saved profit as
// secondary actions beside the field, and the actions that save the profit for her next orders.
//
// The figures are the cart's and the review's (priceEquation.ts over linePreview): the action bar, the cart and the
// review read the same value. The rolling is display only: the add reads the exact amount from the purchase's state.
import React, { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, TextInput, View, type TextStyle } from "react-native";
import { ChevronDown, Sparkles } from "lucide-react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { PumpCounter, useReduceMotion } from "@naturecare/ui";
import { PriceEquation, type PriceEquationProps, type ProfitMetrics } from "@naturecare/ui/src/PriceEquation";
import { Chip, Txt } from "../../design/kit";
import { usePalette, themedStyles, useCorners } from "../../design/Theme";
import { formatAmount, formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { MotionIcon } from "../../design/MotionIcon";
import { StateReveal } from "../../design/StateReveal";
import { ease, motionDuration, ReduceMotion } from "../../design/motion";
import type { Product } from "../model";
import { CustomerTarget, PriceAdvice } from "./PriceAdvice";
import { suggestedCap } from "./suggestedProfit";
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
  const [picked, setPicked] = useState("");
  const choices = profitChoices(product.max_profit, remembered, product.price, product.open_profit);
  const equation = priceEquation(product, qty, value, preview.unit != null ? preview : undefined);
  return (
    <PriceCardEditor value={value} onChange={(text) => { setPicked(""); onChange(text); }}
      equation={equation} problem={quantityInvalid ? "" : equation.problem}
      labels={{ base: "سعر المنتج", profit: "ربحك", customer: "سعر الزبون", customerNote: bundle ? "للقطعة المدفوعة" : "للقطعة" }}
      accessibilityLabel={equationLabel(equation)} fieldLabel="ربحك لكل قطعة (ل.س)"
      fieldHint={hideAmounts || product.open_profit ? undefined : `حتى ${formatMoney(suggestedCap(product))}`}
      baseNote={deal && regular != null && equation.base === product.price
        ? <Txt kind="caption" tone="faint" style={styles.struck} numberOfLines={1} accessibilityLabel={`بدل ${formatMoney(regular)}`}
            testID="product-offer-price">{formatAmount(regular)}</Txt>
        : "قبل ربحك"}
      note={hideAmounts ? undefined : note}
      cap={!hideAmounts && (product.open_profit ? "ربح مفتوح" : <>{deal ? "سقف ربحك بسعر العرض " : "سقف ربحك "}
        <Txt kind="caption" tone="success" style={styles.bold}>{formatMoney(suggestedCap(product))}</Txt></>)}
      choices={change => <>
        <View style={styles.choices}>
          {choices.map((choice) => (
            <Chip key={choice.key} title={choice.label} disabled={choice.disabled}
              active={picked === choice.key && equation.profit === choice.amount && !choice.disabled}
              onPress={() => { setPicked(choice.key); change(String(choice.amount)); }} />
          ))}
        </View>
        {!hideAmounts && <CustomerTarget key={product.id} base={equation.base} max={product.max_profit} apply={change} />}
        {remembered != null && remembered > product.max_profit && (
          <Txt kind="caption" tone="warning">{deal ? "ربحك المحفوظ أعلى من سقف العرض." : "ربحك المحفوظ أعلى من السقف الحالي."}</Txt>
        )}
      </>}>
      {equation.total != null && qty > 0 && (
        <View style={styles.earning}>
          <Txt kind="small" tone="soft">ربحك الكلي (تقدير){qty > 1 ? ` · ${pieces(qty)}` : ""}</Txt>
          {/* Her total rolls with the customer's price above it (plan 012). */}
          <PumpCounter testID="profit-total" value={(equation.profit ?? 0) * qty} color={colors.success} size={15} pace="brisk" hidden={hideAmounts} />
        </View>
      )}
      <PriceAdvice product={product} base={equation.base} amount={equation.profit} hidden={hideAmounts} change={onChange} />
      {footer}
    </PriceCardEditor>
  );
}

// Both kinds of pricing use the identical interactive card. The caller owns the rule, the figures and the
// wording: a team price must never run through a sale's offer, saved-profit or quantity calculations.
type EditorProps = {
  value: string;
  onChange: (value: string) => void;
  equation: Pick<ReturnType<typeof priceEquation>, "base" | "profit" | "unit">;
  problem: string;
  labels: NonNullable<PriceEquationProps["labels"]>;
  accessibilityLabel: string;
  fieldLabel: string;
  fieldHint?: string;
  wholeAmount?: boolean;
  baseNote: ReactNode;
  cap: ReactNode;
  note?: string;
  choices?: (change: (value: string) => void) => ReactNode;
  /** A long help panel can exceed the keyboard viewport. Keep the equation itself in sight. */
  focusEquation?: boolean;
  disabled?: boolean;
  children?: ReactNode;
};

export function PriceCardEditor({ value, onChange, equation, problem, labels, accessibilityLabel, fieldLabel, fieldHint, wholeAmount, baseNote, cap,
  note, choices, focusEquation, disabled, children }: EditorProps) {
  const colors = usePalette();
  const styles = useStyles();
  const card = useRef<React.ComponentRef<typeof View>>(null);
  const formula = useRef<React.ComponentRef<typeof View>>(null);
  const [helping, setHelping] = useState(false);

  // A screen reader hears the new customer's price once, after her typing has settled (not on every key).
  const [typed, setTyped] = useState(false);
  useEffect(() => {
    if (!typed) return;
    const unit = equation.unit;
    const timer = setTimeout(() => {
      AccessibilityInfo.announceForAccessibility(unit == null ? `${labels.customer} غير متاح حتى يصح الربح` : `${labels.customer} ${formatMoney(unit)} للقطعة`);
    }, 900);
    return () => clearTimeout(timer);
  }, [equation.unit, labels.customer, typed]);
  const change = (text: string) => { setTyped(true); onChange(text); };
  const arrow = useAnimatedStyle(() => ({ transform: [{ rotate: withTiming(helping ? "180deg" : "0deg", {
    duration: motionDuration.feedback, easing: ease, reduceMotion: ReduceMotion.System,
  }) }] }), [helping]);

  const row = (
    <PriceEquation testID="price-equation" base={equation.base} customer={equation.unit} accessibilityLabel={accessibilityLabel}
      labels={labels} baseNote={baseNote}
      profit={(metrics) => <ProfitBox value={value} onChange={change} invalid={!!problem} cardRef={focusEquation ? formula : card} label={fieldLabel} hint={fieldHint}
        disabled={disabled} wholeAmount={wholeAmount} metrics={metrics} />} />
  );

  return (
    <View ref={card} collapsable={false} style={styles.card} testID="price-card">
      {focusEquation ? <View ref={formula} collapsable={false}>{row}</View> : row}
      {/* The reason next to the field, read as soon as it appears; the add waits until the amount is valid. */}
      {/* Each line slides in (StateReveal, as the helper panel) instead of pushing the card down in one frame (plan 010). */}
      {!!problem && <StateReveal stateKey={problem}>
        <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" testID="profit-problem" style={styles.center}>{problem}</Txt>
      </StateReveal>}
      {!!note && <StateReveal stateKey={note}>
        <Txt kind="caption" tone="warning" testID="profit-clamped" accessibilityLiveRegion="polite" style={styles.center}>{note}</Txt>
      </StateReveal>}
      <View style={styles.helpers}>
        {!!cap && <Txt kind="caption" tone="soft" style={styles.cap} testID="profit-cap">{cap}</Txt>}
        {!!choices && <Pressable accessibilityRole="button" accessibilityLabel="ساعدني بالاختيار" accessibilityState={{ expanded: helping, disabled }}
          aria-expanded={helping} disabled={disabled} onPress={() => setHelping(!helping)}
          style={({ pressed }) => [styles.toggle, pressed && styles.pressed]} testID="profit-help">
          {({ pressed }) => <><MotionIcon icon={Sparkles} size={15} color={colors.brand} pressed={pressed} selected={helping} />
            <Txt kind="caption" tone="brand" style={styles.bold}>ساعدني</Txt>
            <Animated.View accessible={false} pointerEvents="none" style={arrow}>
              <MotionIcon icon={ChevronDown} size={15} color={colors.brand} pressed={pressed} selected={helping} />
            </Animated.View></>}
        </Pressable>}
      </View>
      {helping && choices && <StateReveal>{choices(change)}</StateReveal>}
      {children}
    </View>
  );
}

/** Her profit for one piece, edited in place inside the equation: a light fill with a thin edge at rest, the brand's
 *  ring while she types (the danger colour while the amount cannot be used). Its digits take the product's price's size
 *  and sit on the row's baseline (the equation's metrics). Decimal keypad, read left to right; the page keeps the whole
 *  card (the field and the customer's price) above the keyboard while she types. */
function ProfitBox({ value, onChange, invalid, cardRef, label, hint, disabled, wholeAmount, metrics }: {
  value: string; onChange: (text: string) => void; invalid: boolean; cardRef: React.RefObject<React.ComponentRef<typeof View> | null>;
  label: string; hint?: string; disabled?: boolean; wholeAmount?: boolean;
  metrics: ProfitMetrics;
}) {
  const colors = usePalette();
  const corners = useCorners();
  const reveal = useContext(KeyboardFocus);
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (invalid && focus) reveal(cardRef); }, [invalid, focus, reveal, cardRef]);
  // One shake when the amount turns invalid (plan 010): the field says «no» where her eyes are. Not on each further key
  // while it stays invalid, and not with reduced motion (the colour and the reason line still say it).
  const reduced = useReduceMotion();
  const shake = useSharedValue(0);
  const wasInvalid = useRef(invalid);
  useEffect(() => {
    if (invalid && !wasInvalid.current && !reduced) {
      shake.set(withSequence(...[-3, 3, -2, 2, 0].map((x) => withTiming(x, { duration: 45, reduceMotion: ReduceMotion.Never }))));
    }
    wasInvalid.current = invalid;
  }, [invalid, reduced, shake]);
  const shaking = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  // The ring fades in on focus (150ms ease-out) and out on blur; the edge under it never changes width, so nothing moves.
  // Reduced motion keeps the fade: it is opacity alone and says where the typing goes.
  const ringed = focus || invalid;
  const ring = useAnimatedStyle(() => ({ opacity: withTiming(ringed ? 1 : 0, { duration: 150, easing: ease, reduceMotion: ReduceMotion.Never }) }), [ringed]);
  const ringColor = invalid ? colors.danger : colors.brand;
  return (
    <Animated.View style={[boxStyles.box, { height: metrics.height, borderRadius: corners.sm, borderColor: colors.fieldLine, backgroundColor: colors.surfaceAlt }, shaking]}>
      <Animated.View pointerEvents="none" style={[boxStyles.halo, { borderRadius: corners.sm + 4, borderColor: invalid ? colors.dangerSoft : colors.brandSoft }, ring]} />
      <Animated.View pointerEvents="none" style={[boxStyles.ring, { borderRadius: corners.sm + 1, borderColor: ringColor }, ring]} />
      <TextInput value={value} onChangeText={onChange} keyboardType={wholeAmount ? "number-pad" : "decimal-pad"} maxLength={14} selectTextOnFocus
        accessibilityLabel={label} accessibilityHint={hint} editable={!disabled} accessibilityState={disabled ? { disabled } : undefined}
        placeholder="—" placeholderTextColor={colors.inkFaint} allowFontScaling={false} testID="profit-input"
        onFocus={() => { setFocus(true); reveal(cardRef); }} onBlur={() => setFocus(false)}
        style={[boxStyles.input, webQuiet, { color: colors.success, fontSize: metrics.size, paddingTop: metrics.sink * 2 }]} />
    </Animated.View>
  );
}

// The browser's own focus outline (square, white on the outside) would show at the ring's corners: the field's ring is
// its focus mark. React Native's types know no "none" outline style; the web build reads it, the apps have no outline.
const webQuiet = Platform.OS === "web" ? ({ outlineStyle: "none" } as unknown as TextStyle) : null;

const boxStyles = StyleSheet.create({
  box: { alignSelf: "stretch", borderWidth: 1, justifyContent: "center" },
  // The ring lies over the 1dp edge, 2dp wide, so the edge itself turns the brand's colour; a soft halo of the brand's
  // tint sits just outside it. Both are overlays: the field never changes size.
  ring: { position: "absolute", top: -1, bottom: -1, left: -1, right: -1, borderWidth: 2 },
  halo: { position: "absolute", top: -4, bottom: -4, left: -4, right: -4, borderWidth: 3 },
  input: { flex: 1, textAlign: "center", textAlignVertical: "center", includeFontPadding: false, writingDirection: "ltr", fontFamily: font.bold,
    paddingBottom: 0, paddingHorizontal: 4, outlineWidth: 0, fontVariant: ["tabular-nums"] },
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
