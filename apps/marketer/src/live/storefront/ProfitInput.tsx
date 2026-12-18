import { PriceAdvice, usePriceRules } from "./PriceAdvice";
import React, { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { Chip, Field, Txt } from "../../design/kit";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import type { Product } from "../model";
import { MotionIcon } from "../../design/MotionIcon";
import { StateReveal } from "../../design/StateReveal";
import { ease, motionDuration, ReduceMotion } from "../../design/motion";
import { suggestedCap } from "./suggestedProfit";
import { profitChoices } from "./pricing";
import { liveOffer } from "./offers";
import { rtlRow } from "./controls";

export function ProfitInput({ product, value, onChange, amount, base, problem, remembered, hideAmounts, autoFocus, note }: {
  product: Product;
  value: string;
  onChange: (value: string) => void;
  amount?: number;
  base?: number;
  problem: string;
  remembered?: number;
  hideAmounts: boolean;
  autoFocus?: boolean;
  /** Why the field starts lower than her saved profit (an offer's lower cap), shown until she changes it. */
  note?: string;
}) {
  const colors = usePalette();
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState("");
  const arrow = useAnimatedStyle(() => ({ transform: [{ rotate: withTiming(expanded ? "180deg" : "0deg", {
    duration: motionDuration.feedback, easing: ease, reduceMotion: ReduceMotion.System,
  }) }] }), [expanded]);
  const rules = usePriceRules();
  const open = product.open_profit ?? rules.open.has(product.id);
  const choices = profitChoices(product.max_profit, remembered, product.price, open);
  // On a time-limited discount the cap is lower, from the discounted price (the server's rule): say so.
  const deal = !!liveOffer(product);
  return (
    <View style={styles.group}>
      <Field label="ربحك لكل قطعة (ل.س)" value={value} onChangeText={(text) => { setSelected(""); onChange(text); }} ltr
        keyboardType="decimal-pad" maxLength={26} autoFocus={autoFocus}
        hint={hideAmounts ? undefined : open ? "ربح مفتوح" : deal ? `سقف ربحك بسعر العرض ${formatMoney(suggestedCap(product))}` : `حتى ${formatMoney(suggestedCap(product))}`}
        error={value.trim() ? problem : undefined} />
      <PriceAdvice product={product} amount={amount} base={base} change={onChange} hidden={hideAmounts} />
      {!!note && !hideAmounts && <Txt kind="caption" tone="warning" testID="profit-clamped" accessibilityLiveRegion="polite">{note}</Txt>}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded} onPress={() => setExpanded(!expanded)}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
        {({ pressed }) => <><MotionIcon icon={Sparkles} size={16} color={colors.brand} pressed={pressed} selected={expanded} />
        <Txt kind="small" tone="brand" style={styles.label}>ساعدني بالاختيار</Txt>
        <Animated.View accessible={false} pointerEvents="none" style={arrow}>
          <MotionIcon icon={ChevronDown} size={16} color={colors.brand} pressed={pressed} selected={expanded} />
        </Animated.View></>}
      </Pressable>
      {expanded && (
        <StateReveal>
          <View style={styles.choices}>
            {choices.map((choice) => (
              <Chip key={choice.key} title={choice.label} disabled={choice.disabled}
                active={selected === choice.key && amount === choice.amount && !choice.disabled}
                onPress={() => { setSelected(choice.key); onChange(String(choice.amount)); }} />
            ))}
          </View>
          {remembered != null && remembered > product.max_profit && (
            <Txt kind="caption" tone="warning">{deal ? "ربحك المحفوظ أعلى من سقف العرض." : "ربحك المحفوظ أعلى من السقف الحالي."}</Txt>
          )}
        </StateReveal>
      )}
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  group: { gap: space.sm },
  toggle: { ...rtlRow, alignSelf: "flex-end", minHeight: touch, gap: space.sm, paddingHorizontal: space.md,
    backgroundColor: color.brandSoft, borderRadius: radius.md },
  label: { fontFamily: font.bold },
  pressed: { opacity: 0.72 },
  choices: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
}));
