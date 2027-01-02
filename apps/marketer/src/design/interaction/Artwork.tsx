import React from "react";
import { View, Pressable } from "react-native";
import { JasmineIcon } from "../JasmineIcon";
import { usePalette } from "../Theme";
import { Txt } from "../kit";
export function Capacity({ active, total, small = false }: { active: number; total: number; small?: boolean }) {
  if (!(total > 0)) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        height: small ? 4 : 6,
        width: "100%",
        borderRadius: 6,
        backgroundColor: "#ffffff38",
        overflow: "hidden",
        alignItems: "flex-end",
      }}
    >
      <View
        style={{
          height: "100%",
          borderRadius: 6,
          backgroundColor: "#ffe7ab",
          width: `${Math.max(0, Math.min(100, (100 * active) / total))}%`,
        }}
      />
    </View>
  );
}
export function Canopy({ type }: { type: "identity" | "net" | "funds" }) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 12, top: 10, opacity: 0.48 }}>
      <JasmineIcon name={type === "identity" ? "people" : "wallet"} size={68} />
    </View>
  );
}
export function PricingFace({ help, title }: { help: boolean; title: string }) {
  return (
    <View style={{ flex: 1, flexDirection: "row-reverse", gap: 12, alignItems: "center", padding: 12 }}>
      <JasmineIcon name={help ? "calc" : "book"} size={help ? 48 : 38} />
      <View style={{ flex: 1 }}>
        <Txt kind="heading" tone={help ? "onBrand" : "brand"}>
          {title}
        </Txt>
        <Txt kind="small" tone={help ? "onBrand" : "soft"}>
          {help ? "اختاري هدفك وراجعي الربح قبل الحفظ" : "استخدمي خطة محفوظة أو عدّليها"}
        </Txt>
      </View>
    </View>
  );
}
export function SendReward({ choose,testID }: { choose: () => void; testID:string }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="إرسال مكافأة"
      onPress={choose}
      testID={testID}
      style={({ pressed }) => ({
        borderRadius: 20,
        backgroundColor: c.brand,
        padding: 16,
        flexDirection: "row-reverse",
        gap: 12,
        alignItems: "center",
        opacity: pressed ? 0.82 : 1,
      })}
    >
      <JasmineIcon name="gift" size={46} />
      <View style={{ flex: 1 }}>
        <Txt kind="heading" tone="onBrand">
          إرسال مكافأة
        </Txt>
        <Txt kind="small" tone="onBrand">
          مبلغ نقدي أو قسيمة شراء
        </Txt>
      </View>
    </Pressable>
  );
}
