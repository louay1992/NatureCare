import React, { useContext, useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { Bookmark, ChevronDown, Info, Pencil, Pin, Sparkles, Undo2, type LucideIcon } from "lucide-react-native";
import { PumpCounter, useReduceMotion } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { useProfitPalette } from "./profitPalette";
import { useTextScale, useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";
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
import { equationLabel, priceEquation } from "./priceEquation";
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
  bundle?: boolean;
  item?: ItemDesk;
  quantityInvalid?: boolean;
  inCart?: boolean;
};
type Edit = { value: string; source?: Source };
const bob = {
  animationName: {
    from: { transform: [{ translateY: 0 }, { rotate: "0deg" }] },
    "32%": { transform: [{ translateY: -3 }, { rotate: "8deg" }] },
    "60%": { transform: [{ translateY: 1 }, { rotate: "-6deg" }] },
    to: { transform: [{ translateY: 0 }, { rotate: "0deg" }] },
  },
  animationDuration: 780,
  animationDelay: 180,
  animationIterationCount: 2,
} as const;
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
  bundle,
  quantityInvalid,
  inCart,
}: PriceCardProps) {
  const c = useProfitPalette(),
    still = useReduceMotion(),
    dark = isDark(useThemeName()),
    width = useWindowDimensions().width;
  const scale = useTextScale(),
    tiny = width < 354,
    small = width < 380;
  const [picked, select] = useState<Source>(),
    [open, show] = useState(true),
    [editing, edit] = useState(false),
    [tip, say] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [undo, setUndo] = useState<Edit[]>([]),
    typed = useRef(false);
  const ref = useRef<React.ComponentRef<typeof View>>(null),
    field = useRef<React.ComponentRef<typeof TextInput>>(null);
  const reveal = useContext(KeyboardFocus);
  const [size, measure] = useState(0);
  const eq = priceEquation(product, qty, value, preview.unit != null ? preview : undefined);
  const issue = quantityInvalid ? "" : eq.problem;
  const rates = itemRates(item?.book, eq.base, product.max_profit);
  const [saved, pinned, , savedBase, source] = item?.pref ?? [];
  const active = picked ?? (saved === eq.profit ? source : null);
  const selected = rates.find((r) => r.key === active);
  const dirty = hasEdit(picked, eq.profit, item?.pref);
  const deal = liveOffer(product);
  const temporary = (deal && saved != null && savedBase !== product.price) || eq.base !== product.price;
  const mismatch = selected && selected.amount !== eq.profit;
  const reason =
    eq.profit == null
      ? "راجعي مبلغ الربح قبل الحفظ."
      : pinned
        ? "سعر المتجر مثبّت. فكّي التثبيت قبل حفظ الربح الجديد."
        : temporary
          ? "سعر مؤقت لهذا الطلب. ربحكِ العادي محفوظ."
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
  function hint(text: string) {
    clearTimeout(timer.current);
    say(text);
    timer.current = setTimeout(() => say(""), 3800);
  }
  function change(text: string, next: Source, join: boolean) {
    if (!join) setUndo((h) => [...h.slice(-23), { value, source: picked }]);
    select(next);
    onChange(text);
    say("");
  }
  const commit = async () => {
    if (!item || !picked || !dirty || reason || eq.profit == null) return false;
    const done = await item.save(picked, eq.profit);
    if (done) {
      setUndo([]);
      say("");
    }
    return done;
  };
  const available = size || width - 64;
  const digits = (v: number | null, px: number, portion: number) =>
    Math.max(
      11,
      Math.floor(Math.min(px, ((available - 28) * portion) / (Math.max(5, formatAmount(v ?? 0).length) * 0.61 * Math.min(1.3, scale)))),
    );
  const height = tiny ? 35 : 40;
  const text = { fontSize: Math.min(14, (small ? 11 : 12) * scale), lineHeight: tiny ? 17 : 20 };
  const amountSize = digits(eq.profit, small ? 16 : 18, 0.29);
  const label = dirty ? (!eq.profit && eq.profit !== 0 ? "غير محفوظ" : pinned ? "مثبّت" : "احفظي ربحكِ") : "";
  const amber = dark ? "#ffd39e" : "#8f470a";
  const info = () =>
    hint(
      [
        product.open_profit ? "ربح مفتوح" : "الحد المسموح للربح " + formatMoney(suggestedCap(product)),
        selected ? "نسبة الخطة " + selected.rate + "٪" : "",
        saved != null ? "الربح المحفوظ " + formatMoney(saved) + (pinned ? " · مثبّت" : "") : "لا سعر محفوظ لزبائنكِ بعد.",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.line, paddingHorizontal: small ? 6 : 10, paddingTop: tiny ? 4 : small ? 5 : 11 },
      ]}
      testID="price-card"
    >
      <View
        ref={ref}
        collapsable={false}
        onLayout={(e) => measure(e.nativeEvent.layout.width)}
        testID="price-equation"
        accessibilityLabel={equationLabel(eq)}
        style={[rtlRow, { alignItems: "flex-end" }]}
      >
        <View style={styles.cell}>
          <Txt kind="caption" tone="soft" style={[text, { color: c.inkSoft }]}>
            سعر المنتج
          </Txt>
          <View style={[styles.number, { height }]}>
            <Txt numeric style={{ fontFamily: font.bold, color: c.ink, fontSize: digits(eq.base, small ? 16 : 18, 0.3) }}>
              {formatAmount(eq.base)}
            </Txt>
          </View>
        </View>
        <Txt tone="soft" style={{ width: 14, textAlign: "center", lineHeight: height, fontSize: 19 }}>
          +
        </Txt>
        <View style={styles.cell}>
          <Pressable
            style={({ pressed }) => [rtlRow, { gap: 3, opacity: pressed ? 0.62 : 1 }]}
            onPress={() => field.current?.focus()}
            accessible={false}
          >
            <Txt tone="success" kind="caption" style={[text, styles.bold, { color: c.success }]}>
              {active === "custom" ? "ربح مخصّص" : "ربحك"}
            </Txt>
            <Pencil size={12} color={c.success} />
          </Pressable>
          <Animated.View
            style={[
              styles.input,
              { height, backgroundColor: c.successSoft, borderColor: issue ? c.danger : editing ? c.success : "transparent" },
              !!issue && !still && shake,
            ]}
          >
            {!editing && eq.profit != null && (
              <View pointerEvents="none">
                <PumpCounter currency={false} value={eq.profit} color={c.success} size={amountSize} pace="brisk" accessible={false} />
              </View>
            )}
            <TextInput
              testID="profit-input"
              ref={field}
              accessibilityLabel="ربحك لكل قطعة (ل.س)"
              editable={!blocked}
              value={value}
              onChangeText={(v) => {
                change(v, "custom", typed.current);
                typed.current = true;
              }}
              keyboardType="decimal-pad"
              maxLength={14}
              placeholder="—"
              placeholderTextColor={c.inkFaint}
              selectTextOnFocus
              allowFontScaling={false}
              onFocus={() => {
                edit(true);
                typed.current = false;
                reveal(ref);
              }}
              onBlur={() => {
                edit(false);
                typed.current = false;
              }}
              style={[
                StyleSheet.absoluteFill,
                styles.entry,
                {
                  fontSize: Math.max(16, amountSize),
                  color: editing || eq.profit == null ? (issue ? c.danger : c.success) : "transparent",
                },
              ]}
            />
          </Animated.View>
        </View>
        <Txt tone="soft" style={{ width: 14, textAlign: "center", lineHeight: height, fontSize: 19 }}>
          =
        </Txt>
        <View style={[styles.cell, { flex: 1.24 }]}>
          <Txt tone="brand" kind="caption" style={[styles.bold, text, { color: c.brand }]}>
            {bundle ? "للقطعة المدفوعة" : "سعر الزبون"}
          </Txt>
          <View style={[styles.number, { height }]}>
            {eq.unit == null ? (
              <Txt tone="brand">—</Txt>
            ) : (
              <PumpCounter
                testID="product-customer-price"
                value={eq.unit}
                currency={false}
                color={c.brand}
                size={digits(eq.unit, small ? 19 : 22, 0.375)}
                pace="brisk"
              />
            )}
          </View>
        </View>
      </View>
      {!!issue && (
        <Txt kind="small" accessibilityRole="alert" tone="danger" testID="profit-problem">
          {issue}
        </Txt>
      )}
      {!!note && !hideAmounts && (
        <Txt kind="caption" tone="warning" testID="profit-clamped">
          {note}
        </Txt>
      )}
      {deal?.regular != null && eq.base === product.price && (
        <Txt testID="product-offer-price" kind="caption" tone="soft" style={{ textDecorationLine: "line-through" }}>
          {formatMoney(deal.regular)}
        </Txt>
      )}
      {item && !hideAmounts && (
        <>
          {open && (
            <StateReveal>
              <ItemChoices
                rates={rates}
                profit={eq.profit}
                active={mismatch ? null : (active ?? (eq.profit === 0 && saved == null ? "zero" : null))}
                busy={blocked}
                onPick={(key, amount, join) => {
                  field.current?.blur();
                  Keyboard.dismiss();
                  if (key !== active || amount !== eq.profit) change(String(amount), key, join);
                }}
              />
            </StateReveal>
          )}
          <View
            style={[
              rtlRow,
              { justifyContent: "space-between", flexWrap: "wrap", borderTopColor: c.line, borderTopWidth: 1, marginTop: small ? 0 : 2 },
            ]}
          >
            <Pressable
              testID="profit-help"
              accessibilityRole="button"
              accessibilityLabel="ساعدني بالاختيار"
              accessibilityState={{ expanded: open }}
              aria-expanded={open}
              onPress={() => show(!open)}
              style={({ pressed }) => [rtlRow, { minHeight: tiny ? 39 : 44, gap: 3, opacity: pressed ? 0.62 : 1 }]}
            >
              <Sparkles size={17} color={c.brand} />
              <Txt kind="caption" tone="brand" style={[styles.bold, { fontSize: 13, color: c.brand }]}>
                ساعدني
              </Txt>
              {!tiny && (
                <Animated.View style={arrow}>
                  <ChevronDown color={c.brand} size={14} />
                </Animated.View>
              )}
            </Pressable>
            <View style={rtlRow}>
              {!!undo.length && (
                <ActionIcon
                  Icon={Undo2}
                  blocked={blocked}
                  label="التراجع"
                  action={() => {
                    const prev = undo[undo.length - 1];
                    typed.current = false;
                    select(prev.source);
                    onChange(prev.value);
                    setUndo(undo.slice(0, -1));
                    say("");
                  }}
                  id="profit-undo"
                />
              )}
              <ActionIcon Icon={Info} label="تفاصيل الربح" action={info} blocked={blocked} id="profit-info" />
              <ActionIcon
                Icon={Pin}
                label={pinned ? "فكّ التثبيت" : "تثبيت السعر"}
                action={() => {
                  if (!pinned && (dirty || saved == null)) {
                    hint("احفظي الربح أولاً بالعلامة المرجعية، ثم ثبّتي السعر.");
                    return;
                  }
                  item.pin();
                }}
                id="product-pin"
                blocked={blocked}
                filled={pinned}
              />
              <Pressable
                accessibilityRole="button"
                testID="item-save"
                disabled={blocked}
                accessibilityLabel={dirty ? "احفظي ربحكِ" : saved == null ? "لم يُحفظ ربح بعد" : "ربحكِ محفوظ"}
                onPress={() => {
                  if (!dirty) return info();
                  if (reason) return hint(reason);
                  void commit();
                }}
                style={({ pressed }) => ({
                  alignItems: "center",
                  justifyContent: "center",
                  minWidth: 40,
                  minHeight: tiny ? 39 : 44,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <View
                  style={[
                    rtlRow,
                    {
                      flexDirection: "row",
                      height: 33,
                      gap: 4,
                      paddingHorizontal: dirty ? (tiny ? 5 : 8) : 0,
                      backgroundColor: dirty ? (dark ? "#543918" : "#fff0d9") : "transparent",
                      borderRadius: 18,
                    },
                  ]}
                >
                  {dirty && !still && (
                    <Animated.View
                      pointerEvents="none"
                      style={[StyleSheet.absoluteFill, { borderRadius: 18, borderWidth: 3, borderColor: "#f29e38", opacity: 0 }, pulse]}
                    />
                  )}
                  <Animated.View
                    key={dirty ? "edit" : saved != null ? "saved" : "initial"}
                    style={still ? undefined : dirty ? bob : saved != null ? savedBounce : undefined}
                  >
                    <Bookmark
                      size={dirty ? 17 : 20}
                      color={dirty ? amber : saved != null ? c.success : c.inkSoft}
                      fill={!dirty && saved != null ? c.success : "none"}
                    />
                  </Animated.View>
                  {dirty && (
                    <Txt kind="caption" style={[styles.bold, { color: amber, fontSize: width <= 390 ? 12 : 13 }]}>
                      {blocked ? "جارٍ الحفظ" : label}
                    </Txt>
                  )}
                </View>
              </Pressable>
            </View>
          </View>
          {qty > 1 && eq.total != null && (
            <View style={[rtlRow, { justifyContent: "space-between", paddingBottom: 6 }]}>
              <Txt kind="caption" tone="soft">
                ربحك الكلي (تقدير)
              </Txt>
              <PumpCounter testID="profit-total" value={(eq.profit ?? 0) * qty} color={c.success} size={15} pace="brisk" />
            </View>
          )}
          {!!mismatch && (
            <Txt kind="caption" tone="warning">
              تغيّرت الشريحة. اختاري الخطة مجدداً.
            </Txt>
          )}
          {!!item.problem && (
            <View>
              <Txt tone="danger" kind="small" accessibilityRole="alert">
                {item.problem}
              </Txt>
              <Button small variant="ghost" title="إعادة التحقّق" onPress={() => item.retry?.()} />
            </View>
          )}
          {!!tip && (
            <Pressable
              onPress={() => say("")}
              style={({ pressed }) => [styles.tip, { backgroundColor: c.brand, opacity: pressed ? 0.75 : 1 }]}
            >
              <Txt kind="small" accessibilityLiveRegion="polite" tone="onBrand" style={{ textAlign: "center" }}>
                {tip}
              </Txt>
            </Pressable>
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
  );
}
const styles = StyleSheet.create({
  card: { boxShadow: "0 6px 21px rgba(30,65,58,0.055)", borderRadius: 21, borderWidth: 1, paddingBottom: 1 },
  bold: { fontFamily: font.bold },
  cell: { flex: 1, alignItems: "center" },
  number: { justifyContent: "center", alignItems: "center" },
  input: { alignSelf: "stretch", borderRadius: 12, borderWidth: 1.5, justifyContent: "center", alignItems: "center" },
  entry: {
    fontFamily: font.bold,
    textAlign: "center",
    writingDirection: "ltr",
    includeFontPadding: false,
    padding: 0,
    outlineWidth: 0,
    fontVariant: ["tabular-nums"],
  },
  tip: {
    position: "absolute",
    bottom: 45,
    paddingHorizontal: 13,
    paddingVertical: 9,
    alignSelf: "center",
    borderRadius: 14,
    maxWidth: "96%",
    zIndex: 4,
  },
});

function ActionIcon({
  Icon,
  label,
  action,
  id,
  blocked,
  filled = false,
}: {
  Icon: LucideIcon;
  label: string;
  action: () => void;
  id: string;
  blocked: boolean;
  filled?: boolean;
}) {
  const c = useProfitPalette(),
    width = useWindowDimensions().width,
    tiny = width < 354;
  return (
    <Pressable
      key={id}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={id}
      disabled={blocked}
      onPress={action}
      style={({ pressed }) => ({
        width: tiny ? 36 : width <= 390 ? 38 : 44,
        height: tiny ? 39 : 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.62 : 1,
      })}
    >
      <Icon
        size={20}
        color={filled ? c.brand : c.inkSoft}
        fill={filled ? c.brand : "none"}
        style={Icon === Pin && !filled ? { transform: [{ rotate: "-32deg" }] } : undefined}
      />
    </Pressable>
  );
}
