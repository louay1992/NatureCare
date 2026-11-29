import React, { useState } from "react";
import { Image } from "expo-image";

// The NatureCare Marketer logo (gold bag, green flower and leaf), shown as designed in the header and on
// sign-in. assets/marketer-mark.png is a 256 px copy of assets/marketer-icon.png, which is the launcher icon.
// uri is a logo set from the console (src/live/BrandLogo.tsx); the bundled mark shows while it loads and
// whenever it cannot be loaded.
const mark = require("../../assets/marketer-mark.png");

export function BrandMark({ size = 46, label, uri }: { size?: number; label?: string; uri?: string }) {
  const [failed, setFailed] = useState<string>();
  const remote = !!uri && uri !== failed;
  return (
    <Image source={remote ? { uri } : mark} placeholder={mark} placeholderContentFit="cover" contentFit="cover"
      cachePolicy="memory-disk" transition={remote ? 180 : 0} onError={() => uri && setFailed(uri)}
      accessible={!!label} accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size * 0.24 }} />
  );
}
