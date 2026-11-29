import React from "react";
import { View } from "react-native";
import { Leaf, ShoppingBag } from "lucide-react-native";
import { usePalette } from "./Theme";

// The app mark drawn from the active theme (bag and leaf on the brand colour), so it never clashes with the
// theme the marketer chose. The launcher icon outside the app stays the fixed green image.
export function BrandMark({ size = 46, label }: { size?: number; label?: string }) {
  const color = usePalette();
  return (
    <View accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: color.brand, alignItems: "center", justifyContent: "center" }}>
      <ShoppingBag size={size * 0.56} strokeWidth={1.7} color={color.onBrand} />
      <View style={{ position: "absolute", top: size * 0.46, alignItems: "center" }}>
        <Leaf size={size * 0.22} strokeWidth={1.6} color={color.gold} fill={color.gold} />
      </View>
    </View>
  );
}
