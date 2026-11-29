import React from "react";
import { Image } from "expo-image";

// The NatureCare Marketer logo (gold bag, green flower and leaf), shown as designed in the header and on
// sign-in. assets/marketer-mark.png is a 256 px copy of assets/marketer-icon.png, which is the launcher icon.
const mark = require("../../assets/marketer-mark.png");

export function BrandMark({ size = 46, label }: { size?: number; label?: string }) {
  return (
    <Image source={mark} contentFit="cover" accessible={!!label} accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size * 0.24 }} />
  );
}
