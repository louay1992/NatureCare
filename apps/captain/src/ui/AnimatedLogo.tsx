// The captain logo, animated from the shared NatureCare emblem, then handed over to the delivery-bike logo (or the
// console's). It assembles once by default; `mode="wait"` keeps a calm loop (the bike breathes) while the app checks the
// session or loads; `intro={false}` starts with the bike in place, for the screen right after the native splash; `once`
// plays the assembly once per session for a place. `variant` (save | fetch | done) picks one of the short shipping
// states drawn from the same emblem (no image hand-over). Static with reduced motion (the kit follows both the app and
// the system setting).
import React from "react";
import { AnimatedLogo as KitLogo } from "@naturecare/ui";
import { useBrandSource } from "../services/branding";

export function AnimatedLogo({ size = 112, testID, active = true, mode = "intro", variant, label, onDone, intro, once }: {
  size?: number; testID?: string; active?: boolean; mode?: "intro" | "wait";
  variant?: "save" | "fetch" | "done"; label?: string; onDone?: () => void; intro?: boolean; once?: string;
}) {
  const image = useBrandSource();
  return <KitLogo size={size} mode={mode} active={active} testID={testID} label={label ?? "شعار كابتن التوصيل"} image={variant ? undefined : image}
    variant={variant} onDone={onDone} intro={intro} once={once} />;
}
