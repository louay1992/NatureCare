// − ٢ +: how many. Plus is on the right, where the hand and the eye start in Arabic; each end is a full 44-point target
// and the figure between them never moves them. `min` 0: the last − takes the product out (it can be brought back).
import React from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import { Minus, Plus } from "lucide-react-native";
import { useUITheme } from "@naturecare/ui/src/theme";
import { arDigits } from "./format";
import { leaf, round } from "./identity";
import { T, rtlRow } from "./ui";

export function QtyStepper({ qty, min = 1, max, name, set, testID, size = 44, style }: {
  qty: number; min?: 0 | 1; max: number; name: string; set: (qty: number) => void; testID?: string; size?: number; style?: ViewStyle;
}) {
  const theme = useUITheme();
  const end = (label: string, to: number, Icon: typeof Plus, disabled: boolean, id: string) => (
    <Pressable onPress={() => set(to)} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} testID={testID && `${testID}-${id}`}
      style={({ pressed }) => ({ width: size, height: size, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.35 : pressed ? 0.55 : 1 })}>
      <Icon size={19} strokeWidth={2.4} color={theme.brand} />
    </Pressable>
  );
  return (
    <View style={[rtlRow, { height: size, justifyContent: "space-between", backgroundColor: theme.brandSoft, ...leaf(round.button) }, style]} testID={testID}>
      {end(qty >= max ? `أقصى عدد من ${name}: ${max}` : `زد عدد ${name}`, qty + 1, Plus, qty >= max, "plus")}
      <View accessibilityLiveRegion="polite" accessibilityLabel={`${qty} من ${name}`} style={{ minWidth: 28 }} testID={testID && `${testID}-value`}>
        <T size={17} bold center color={theme.brand} style={{ fontVariant: ["tabular-nums"] }}>{arDigits(String(qty))}</T>
      </View>
      {end(qty > min + (min ? 0 : 1) ? `أنقص عدد ${name}` : min ? `أقل عدد من ${name}` : `أزل ${name} من السلة`, qty - 1, Minus, qty <= min, "minus")}
    </View>
  );
}
