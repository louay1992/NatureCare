import React from "react";
import { View } from "react-native";
import { CheckCircle2, Circle, Lightbulb, Package } from "lucide-react-native";
import { ActionPressable } from "../../design/ActionPressable";
import { Txt, Chip } from "../../design/kit";
import { font, radius } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { formatMoney as money } from "../../design/format";
import { CatalogueImage } from "../imageCache/CatalogueImage";
import type { Product } from "../model";
import { cardImage } from "./productsHome";
import { rtlRow } from "./controls";
import { steps } from "./guidedPricing";

export const bold = { fontFamily: font.bold };
export const row = [rtlRow, { gap: 8, flexWrap: "wrap" as const }];
export const between = [...row, { justifyContent: "space-between" as const }];
export const stack = { gap: 10 };
export function Hit({
  children,
  onPress,
  id,
  active,
  disabled,
  label,
}: {
  children: React.ReactNode;
  onPress: () => void;
  id?: string;
  active?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  const c = usePalette();
  return (
    <ActionPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      testID={id}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        backgroundColor: active ? c.brandSoft : c.surface,
        borderRadius: radius.lg,
        borderWidth: active ? 2 : 1,
        padding: active ? 13 : 14,
        borderColor: active ? c.brand : c.line,
        opacity: disabled ? 0.54 : pressed ? 0.74 : 1,
        minHeight: 50,
        gap: 8,
      })}
    >
      {children}
    </ActionPressable>
  );
}
export function Check({ on }: { on: boolean }) {
  const c = usePalette();
  const Mark = on ? CheckCircle2 : Circle;
  return <Mark size={21} color={on ? c.brand : c.inkSoft} aria-hidden />;
}
export function Hint({ children }: { children: React.ReactNode }) {
  const c = usePalette();
  return (
    <View style={[rtlRow, { padding: 12, gap: 10, borderRadius: radius.md, backgroundColor: c.goldSoft }]}>
      <Lightbulb size={21} color={c.goldInk} aria-hidden />
      <Txt kind="small" tone="gold" style={{ flex: 1 }}>
        {children}
      </Txt>
    </View>
  );
}
export function Piece({ p, children }: { p: Product; children?: React.ReactNode }) {
  const c = usePalette(),
    uri = cardImage(p);
  return (
    <View style={[rtlRow, { gap: 10 }]}>
      <View
        style={{
          width: 60,
          height: 64,
          borderRadius: radius.md,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: c.ivory,
        }}
      >
        {uri ? (
          <CatalogueImage
            source={uri}
            recyclingKey={uri}
            resolution="thumb"
            cachePolicy="memory-disk"
            contentFit="contain"
            style={{ width: 56, height: 60 }}
          />
        ) : (
          <Package color={c.inkSoft} size={28} aria-hidden />
        )}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Txt style={bold}>{p.name}</Txt>
        <Txt kind="small" tone="soft">
          سعر الشركة {money(p.price)}
        </Txt>
        {children}
      </View>
    </View>
  );
}
export function Rounding({ step, set }: { step: number; set: (n: number) => void }) {
  return (
    <View style={stack}>
      <Chip
        testID="round-sale"
        title={"تقريب سعر الزبون · " + (step ? "لأقرب " + step + " ل.س" : "متوقّف")}
        active={!!step}
        onPress={() => set(step ? 0 : 10)}
      />
      {!!step && (
        <View style={row}>
          {steps.slice(1).map((n) => (
            <Chip radio key={n} title={n + " ل.س"} testID={"round-" + n} active={n === step} onPress={() => set(n)} />
          ))}
        </View>
      )}
    </View>
  );
}
