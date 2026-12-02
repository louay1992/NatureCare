// The captain logo, animated from the shared NatureCare emblem: the gold ring draws, the flower blooms, the leaf
// sprouts, then the emblem hands over to the delivery-bike logo. In "wait" mode it keeps a calm loop while the app
// checks the session or loads. Static with reduced motion (the kit follows both the app and the system setting).
import React from "react";
import { AnimatedLogo as KitLogo } from "@naturecare/ui";
import { useBrandSource } from "../services/branding";

export function AnimatedLogo({ size = 112, testID, active = true, mode = "wait" }: { size?: number; ring?: string; testID?: string; active?: boolean; mode?: "intro" | "wait" }) {
  const image = useBrandSource();
  return <KitLogo size={size} mode={mode} active={active} testID={testID} label="شعار كابتن التوصيل" image={image} />;
}
