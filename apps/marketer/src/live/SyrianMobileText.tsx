import React from "react";
import { Platform } from "react-native";
import { Txt } from "../design/kit";
import { validateSyrianMobile } from "./syrianMobile";

/** A selectable phone has its own LTR text run. Its actual string contains no bidi controls or grouping spaces,
 * so native long-press copy and browser selection both produce a clean number which can be pasted unchanged. */
export function SyrianMobileText({ value, style, ...props }: Omit<React.ComponentProps<typeof Txt>, "children"> & { value: string }) {
  const phone = validateSyrianMobile(value, { allowLegacyPrefix: true, allowLegacyFormat: true });
  return <Txt {...props} selectable {...(Platform.OS === "web" ? { dir: "ltr" } : {})}
    style={[style, { direction: "ltr", writingDirection: "ltr", textAlign: "left" }]}>
    {phone.canonical ?? phone.normalized}
  </Txt>;
}
