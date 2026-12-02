// The captain logo, animated from the shared NatureCare emblem: the gold ring draws, the flower blooms, the leaf
// sprouts, then the emblem hands over to the delivery-bike logo. In "wait" mode it keeps a calm loop while the app
// checks the session or loads. `variant` (save | fetch | done) picks one of the short shipping states drawn from the
// same emblem (no image hand-over). Static with reduced motion (the kit follows both the app and the system setting).
import React from "react";
import { AnimatedLogo as KitLogo } from "@naturecare/ui";
import { useBrandSource } from "../services/branding";

export function AnimatedLogo({ size = 112, testID, active = true, mode = "wait", variant, label, onDone }: {
  size?: number; ring?: string; testID?: string; active?: boolean; mode?: "intro" | "wait";
  variant?: "save" | "fetch" | "done"; label?: string; onDone?: () => void;
}) {
  const image = useBrandSource();
  return <KitLogo size={size} mode={mode} active={active} testID={testID} label={label ?? "شعار كابتن التوصيل"} image={variant ? undefined : image}
    variant={variant} onDone={onDone} />;
}
