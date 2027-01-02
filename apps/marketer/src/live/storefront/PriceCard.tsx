import React, { useContext, useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { Bookmark, ChevronDown, CircleCheck, Info, Pencil, Pin, PinOff, Sparkles, Undo2 } from "lucide-react-native";
import { PumpCounter, useReduceMotion } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { ProfitComparison } from "./ProfitComparison";
import { useTextScale } from "../../design/Theme";
import { useCollectionPalette as usePalette } from "../collection/collectionPalette";

import { formatAmount, formatMoney } from "../../design/format";
import { font } from "../../design/tokens";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { StateReveal } from "../../design/StateReveal";
import type { Product } from "../model";
import { ItemChoices } from "./ItemChoices";
import { ProfitLeave } from "./ProfitLeave";
import { itemRates, hasEdit, type ItemDesk, type Source } from "../pricing/itemChoice";
import { suggestedCap } from "./suggestedProfit";
import { liveOffer } from "./offers";
import { equationLabel, priceEquation, profitForTarget } from "./priceEquation";
import { rtlRow } from "./controls";

const savedBounce = {
  animationName: { from: { transform: [{ scale: 0.75 }] }, "55%": { transform: [{ scale: 1.18 }] }, to: { transform: [{ scale: 1 }] } },
  animationDuration: 300,
};
export type PriceCardProps = {
  product: Product;
  qty: number;
  value: string;
  onChange: (value: string) => void;
  preview: { unit?: number; profit?: number; total?: number; problem?: string };
  hideAmounts: boolean;
  note?: string;
  paidBase?: number;
  children: React.ReactNode;
  item?: ItemDesk;
  quantityInvalid?: boolean;
  inCart?: boolean;
};
type Edit = { value: string; source?: Source; target?: string };
const pulse = {
  animationName: { from: { opacity: 0.12 }, "45%": { opacity: 0.42 }, to: { opacity: 0 } },
  animationDuration: 880,
  animationIterationCount: 2,
} as const;
const shake = {
  animationName: {
    from: { transform: [{ translateX: 0 }] },
    "20%": { transform: [{ translateX: -3 }] },
    "40%": { transform: [{ translateX: 3 }] },
    "60%": { transform: [{ translateX: -2 }] },
    "80%": { transform: [{ translateX: 2 }] },
    to: { transform: [{ translateX: 0 }] },
  },
  animationDuration: 240,
} as const;

export function PriceCard({
  product,
  qty,
  value,
  onChange,
  preview,
  item,
  hideAmounts,
  note,
  paidBase,
  quantityInvalid,
  inCart,
  children,
}: PriceCardProps) {
  const c = usePalette(),
    still = useReduceMotion(),
    width = useWindowDimensions().width;
  const scale = useTextScale(),
    tiny = width < 354,
    small = width < 380;
  const [picked, select] = useState<Source>(),
    [open, show] = useState(true);
  const [editing, edit] = useState<"target" | "profit">(),
    [target, setTarget] = useState<string>();
  const [tip, say] = useState(""),
    [success, setSuccess] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [undo, setUndo] = useState<Edit[]>([]),
    typed = useRef(false);
  const ref = useRef<React.ComponentRef<typeof View>>(null),
    field = useRef<React.ComponentRef<typeof TextInput>>(null);
  const quote = useRef<React.ComponentRef<typeof TextInput>>(null);
  const reveal = useContext(KeyboardFocus);
  const [size, measure] = useState(0);
  const eq = priceEquation(product, qty, value, preview.unit != null ? preview : undefined);
  // A paid bundle or a removed offer can have a different base. Keep that
  // base even while one of the inputs is invalid and the line has no total.
  const base = paidBase ?? eq.base;
  const invalidTarget = target != null && eq.unit == null;
  const issue = quantityInvalid
    ? ""
    : invalidTarget
      ? product.open_profit
        ? "سعر الزبون يبدأ من " + formatMoney(base)
        : "سعر القطعة من " + formatAmount(base) + " إلى " + formatMoney(base + product.max_profit)
      : eq.problem;
  const rates = itemRates(item?.book, base, product.max_profit);
  const [saved, pinned, , savedBase, source] = item?.pref ?? [];
  const active = picked ?? (saved === eq.profit ? source : null);
  const selected = rates.find((r) => r.key === active);
  const dirty = hasEdit(picked, eq.profit, item?.pref);
  const deal = liveOffer(product);
  const temporary = (deal && saved != null && savedBase !== product.price) || base !== product.price;
  const mismatch = selected && selected.amount !== eq.profit;
  const reason =
    eq.profit == null
      ? "راجعي مبلغ الربح قبل الحفظ."
      : pinned
        ? "فكّي التثبيت لحفظ التغيير."
        : temporary
          ? "ينطبق الربح على هذا الطلب فقط."
          : mismatch
            ? "تغيّرت الشريحة. اختاري الخطة مجدداً."
            : item?.unsure
              ? "تحقّقي من نتيجة الحفظ قبل المغادرة."
              : !item?.book
                ? "بانتظار خطط التسعير."
                : "";
  const blocked = !!item?.busy;
  const arrow = useAnimatedStyle(
    () => ({ transform: [{ rotate: withTiming(open ? "180deg" : "0deg", { duration: still ? 0 : 270 }) }] }),
    [open, still],
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (editing && issue) reveal(ref);
  }, [issue, editing, reveal]);
  function hint() {
    clearTimeout(timer.current);
    const text = [
      product.open_profit ? "ربح مفتوح" : "الحد المسموح للربح " + formatMoney(suggestedCap(product)),
      selected ? "نسبة الخطة " + selected.rate + "٪" : "",
      saved != null ? "الربح المحفوظ " + formatMoney(saved) + (pinned ? " · مثبّت" : "") : "لا سعر محفوظ لزبائنكِ بعد.",
    ]
      .filter(Boolean)
      .join("\n");
    say(tip ? "" : text);
    timer.current = setTimeout(() => say(""), 3800);
  }
  function change(text: string, next: Source, join: boolean, raw?: string) {
    if (!join) setUndo((h) => [...h.slice(-23), { value, source: picked, target }]);
    select(next);
    setTarget(raw);
    onChange(text);
    say("");
    setSuccess(false);
  }
  function back() {
    const prev = undo[undo.length - 1];
    if (!prev || blocked) return;
    typed.current = false;
    select(prev.source);
    setTarget(prev.target);
    onChange(prev.value);
    setUndo(undo.slice(0, -1));
    say("");
    setSuccess(false);
  }
  const committing = useRef(false);
  const commit = async () => {
    if (!item || reason || eq.profit == null || blocked || committing.current) return false;
    committing.current = true;
    try {
      const done = await item.save(picked ?? (eq.profit === 0 ? "zero" : "custom"), eq.profit);
      if (done) {
        setUndo([]);
        say("");
        setSuccess(true);
      }
      return done;
    } finally {
      committing.current = false;
    }
  };
  if (hideAmounts)
    return (
      <>
        <Txt kind="small" tone="soft">
          المبالغ مخفيّة بحسب تفضيلات العرض.
        </Txt>
        {children}
      </>
    );
  const available = size || width - 64;
  const digits = (v: number | null, px: number, portion: number, withCurrency = false) =>
    Math.max(
      10,
      Math.floor(
        Math.min(
          px,
          ((available - 16) * portion - (withCurrency ? 23 : 0)) / (Math.max(4, formatAmount(v ?? 0).length) * 0.61 * Math.min(1.3, scale)),
        ),
      ),
    );
  const text = { fontSize: Math.min(14, (tiny ? 11 : 12) * scale), lineHeight: tiny ? 17 : 20 };
  const valid = eq.profit != null;
  const ask = dirty || saved == null || saved !== eq.profit;
  const pin = valid && !temporary && (!!pinned || !ask);
  const canSave = valid && !temporary && !pinned && ask;
  const status = !valid
    ? invalidTarget
      ? "راجعي سعر الزبون"
      : "راجعي ربح القطعة"
    : temporary
      ? "سعر عرض مؤقّت"
      : pinned
        ? dirty
          ? "الربح المحفوظ مثبّت"
          : "الربح مثبّت"
        : ask
          ? saved == null && !dirty
            ? "الربح غير محدّد"
            : "تغيير غير محفوظ"
          : success
            ? "تمّ حفظ الربح"
            : "الربح محفوظ";
  const subtitle =
    pinned && !dirty
      ? "فكّ التثبيت يُبقي المبلغ كما هو."
      : reason ||
        (ask ? (saved == null ? "احفظيه لطلباتكِ القادمة." : "المحفوظ " + formatMoney(saved) + " للقطعة") : "يحمي ربحكِ من التسعير الجماعي.");
  const ButtonIcon = pin ? (pinned ? PinOff : Pin) : Bookmark;
  const actionTitle = pin ? (pinned ? "فكّ التثبيت" : "تثبيت الربح") : item?.problem ? "إعادة المحاولة" : "حفظ الربح";
  const actionDisabled = blocked || !!item?.unsure || (!pin && !!reason);
  const attention = pin ? success && !pinned : dirty;
  function input(kind: "profit" | "target") {
    const isQuote = kind === "target",
      amount = isQuote ? eq.unit : eq.profit,
      focus = editing === kind;
    const error = !!issue && invalidTarget === isQuote;
    const ink = error ? c.danger : isQuote ? c.brand : c.ink;
    const amountSize = digits(amount, small ? 16 : 18, isQuote ? 0.36 : 0.3, isQuote);
    const label = isQuote ? "سعر الزبون" : "ربح القطعة";
    const control = isQuote ? quote : field;
    return (
      <View style={[styles.cell, isQuote && { flex: 1.2 }]}>
        <Pressable
          accessible={false}
          style={({ pressed }) => [styles.pencil, { opacity: pressed ? 0.65 : 1 }]}
          onPress={() => control.current?.focus()}
        >
          <Txt kind="caption" tone="soft" style={text}>
            {label}
          </Txt>
          <Pencil size={12} color={c.inkSoft} />
        </Pressable>
        <Animated.View
          style={[
            styles.input,
            { backgroundColor: isQuote ? c.surface : c.ivory, borderColor: error ? c.danger : focus ? c.brand : c.lineStrong },
            error && !still && shake,
          ]}
        >
          {!focus && amount != null && (
            <View pointerEvents="none">
              <PumpCounter
                testID={isQuote ? "product-customer-price" : undefined}
                currency={isQuote ? "ل.س" : false}
                value={amount}
                color={ink}
                size={amountSize}
                pace="brisk"
                accessible={false}
              />
            </View>
          )}
          <TextInput
            testID={isQuote ? "customer-target" : "profit-input"}
            ref={control}
            accessibilityLabel={isQuote ? "سعر الزبون للقطعة بالليرة السورية" : "ربحك لكل قطعة (ل.س)"}
            editable={!blocked}
            value={isQuote ? (target ?? String(eq.unit ?? "")) : value}
            onChangeText={(raw) => {
              if (isQuote) change(profitForTarget(raw, base, product.max_profit), "custom", typed.current, raw);
              else change(raw, "custom", typed.current);
              typed.current = true;
            }}
            keyboardType="decimal-pad"
            maxLength={isQuote ? 16 : 14}
            placeholder="—"
            placeholderTextColor={c.inkFaint}
            selectTextOnFocus
            allowFontScaling={false}
            returnKeyType="done"
            onFocus={() => {
              edit(kind);
              typed.current = false;
              reveal(ref);
            }}
            onBlur={() => {
              edit(undefined);
              typed.current = false;
              if (isQuote && eq.unit != null) setTarget(undefined);
            }}
            style={[
              StyleSheet.absoluteFill,
              styles.entry,
              { fontSize: Math.max(16, amountSize), color: focus || amount == null ? ink : "transparent" },
            ]}
          />
        </Animated.View>
      </View>
    );
  }
  return (
    <>
      <View testID="price-card" style={{ gap: 8 }}>
        <View ref={ref} collapsable={false} onLayout={(e) => measure(e.nativeEvent.layout.width)}>
          <View
            testID="price-equation"
            accessibilityLabel={equationLabel({ ...eq, base })}
            style={[rtlRow, { alignItems: "flex-end", gap: 6 }]}
          >
            <View style={styles.cell}>
              <Txt kind="caption" tone="soft" style={text}>
                سعر الشركة
              </Txt>
              <View style={styles.number}>
                <Txt
                  testID="motion-amount-base" numeric
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ fontFamily: font.bold, fontSize: digits(base, 17, 0.32, true) }}
                >
                  {formatMoney(base)}
                </Txt>
              </View>
            </View>
            {input("profit")}
            {input("target")}
          </View>
          {!!issue && (
            <Txt kind="small" accessibilityRole="alert" tone="danger" testID="profit-problem">
              {issue}
            </Txt>
          )}
          {!!note && (
            <Txt kind="caption" tone="warning" testID="profit-clamped">
              {note}
            </Txt>
          )}
          {deal?.regular != null && base === product.price && (
            <Txt testID="product-offer-price" kind="caption" tone="soft" style={{ textDecorationLine: "line-through" }}>
              {formatMoney(deal.regular)}
            </Txt>
          )}
        </View>
        {!!item && (
          <>
            <View style={[styles.help, { backgroundColor: c.brandSoft, borderColor: c.line }]}>
              <Pressable
                testID="profit-help"
                accessibilityRole="button"
                accessibilityLabel="ساعدني باختيار الربح"
                accessibilityState={{ expanded: open }}
                aria-expanded={open}
                onPress={() => show(!open)}
                style={({ pressed }) => [rtlRow, { minHeight: 44, gap: 6, opacity: pressed ? 0.62 : 1 }]}
              >
                <Sparkles size={17} color={c.brand} />
                <Txt kind="small" style={[styles.bold, { flex: 1 }]}>
                  ساعدني باختيار الربح
                </Txt>
                {!open && (
                  <Txt kind="caption" tone="brand">
                    {active === "custom" ? "مخصّص" : active === "zero" ? "بلا ربح" : selected?.name}
                  </Txt>
                )}
                <Animated.View style={arrow}>
                  <ChevronDown color={c.brand} size={17} />
                </Animated.View>
              </Pressable>
              {open && (
                <StateReveal>
                  <ItemChoices
                    rates={rates}
                    profit={eq.profit}
                    ceiling={product.open_profit ? undefined : product.max_profit}
                    active={mismatch ? null : active}
                    busy={blocked}
                    onManual={() => field.current?.focus()}
                    cancelDrag={back}
                    onPick={(key, amount, join) => {
                      field.current?.blur();
                      quote.current?.blur();
                      Keyboard.dismiss();
                      if (key !== active || amount !== eq.profit) change(String(amount), key, join);
                    }}
                  />
                </StateReveal>
              )}
            </View>
            <View style={[rtlRow, { gap: 4, minHeight: 63, paddingVertical: 5 }]}>
              <Pressable
                testID="profit-info"
                accessibilityRole="button"
                accessibilityLabel={pin && !dirty ? "ربحكِ محفوظ" : "تفاصيل الربح"}
                style={({ pressed }) => ({ flex: 1, minHeight: 44, justifyContent: "center", opacity: pressed ? 0.68 : 1 })}
                onPress={hint}
              >
                <View style={[rtlRow, { gap: 4 }]}>
                  {pin && !dirty ? (
                    <Animated.View key={status} style={success && !still ? savedBounce : undefined}>
                      <CircleCheck size={16} color={c.brand} />
                    </Animated.View>
                  ) : (
                    <Info size={14} color={c.warning} />
                  )}
                  <Txt kind="small" tone={pin && !dirty ? "brand" : "warning"} style={[styles.bold, { flexShrink: 1 }]}>
                    {status}
                  </Txt>
                </View>
                <Txt kind="caption" tone="soft" style={[text, { fontSize: tiny ? 11 : 12 }]}>
                  {subtitle}
                </Txt>
              </Pressable>
              {(pin || canSave) && (
                <Animated.View
                  key={pin ? "pin" : active}
                  style={[styles.action, { backgroundColor: pin ? c.brandSoft : c.brand, borderColor: pin ? c.lineStrong : c.brand }]}
                >
                  {attention && !still && <Animated.View pointerEvents="none" style={[styles.outline, { borderColor: c.gold }, pulse]} />}
                  <Pressable
                    accessibilityRole="button"
                    testID={pin ? "product-pin" : "item-save"}
                    disabled={actionDisabled}
                    accessibilityLabel={actionTitle}
                    accessibilityState={{ disabled: actionDisabled, busy: blocked }}
                    onPress={() => (pin ? item.pin() : void commit())}
                    style={({ pressed }) => [
                      styles.actionBody,
                      { paddingHorizontal: tiny ? 7 : 12, opacity: pressed || actionDisabled ? 0.65 : 1 },
                    ]}
                  >
                    <ButtonIcon size={17} color={pin ? c.brand : c.onBrand} />
                    <Txt kind="small" style={[styles.bold, { color: pin ? c.brand : c.onBrand, fontSize: tiny ? 12 : 14 }]}>
                      {blocked ? "جارٍ الحفظ" : actionTitle}
                    </Txt>
                  </Pressable>
                </Animated.View>
              )}
              {!!undo.length && (
                <Pressable
                  testID="profit-undo"
                  accessibilityRole="button"
                  accessibilityLabel="التراجع"
                  disabled={blocked}
                  style={({ pressed }) => [styles.undo, { opacity: pressed ? 0.65 : 1 }]}
                  onPress={back}
                >
                  <Undo2 size={18} color={c.brand} />
                </Pressable>
              )}
            </View>
            {!!item.problem && (
              <View>
                <Txt tone="danger" kind="small" accessibilityRole="alert">
                  {item.problem}
                </Txt>
                <Button small variant="ghost" title="إعادة التحقّق" onPress={() => item.retry?.()} />
              </View>
            )}
            {!!tip && (
              <Txt kind="small" accessibilityLiveRegion="polite" tone="brand" style={[styles.note, { backgroundColor: c.brandSoft }]}>
                {tip}
              </Txt>
            )}
            <ProfitLeave
              item={item}
              name={product.name}
              dirty={dirty}
              amount={eq.profit}
              source={picked}
              reason={reason}
              commit={commit}
              inCart={!!inCart}
            />
          </>
        )}
      </View>
      {children}
      {!!rates[1] && <ProfitComparison product={product} qty={qty} profit={eq.profit} balanced={rates[1]} />}
    </>
  );
}

const styles = StyleSheet.create({
  bold: { fontFamily: font.bold },
  cell: { flex: 1, alignItems: "center", gap: 4 },
  number: { justifyContent: "center", alignItems: "center", height: 44 },
  pencil: { ...rtlRow, gap: 4 },
  input: {
    alignSelf: "stretch",
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  entry: {
    fontFamily: font.bold,
    textAlign: "center",
    writingDirection: "ltr",
    includeFontPadding: false,
    padding: 0,
    outlineWidth: 0,
    fontVariant: ["tabular-nums"],
  },
  help: { borderWidth: 1, borderRadius: 21, paddingHorizontal: 9 },
  action: { borderRadius: 14, borderWidth: 1 },
  actionBody: { ...rtlRow, minHeight: 44, gap: 6, justifyContent: "center" },
  undo: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  note: { borderRadius: 12, padding: 12 },
  outline: { ...StyleSheet.absoluteFill, borderRadius: 14, borderWidth: 3, opacity: 0 },
});
