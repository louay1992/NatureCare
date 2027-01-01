// One rule of laying out on the phone and in the browser. By its older rule Android lets a part that may grow take the whole height that is
// left whenever its parent has no height of its own: a button at the foot of a page then stood as tall as the page. The browser, and the
// standard, give such a part what it needs. Everything under this follows the standard.
import React, { type ReactNode } from "react";
import * as Native from "react-native";

const Strict = Native.Platform.OS === "web" ? null : Native.experimental_LayoutConformance;

export function SameLayout({ children }: { children: ReactNode }) {
  return Strict ? <Strict mode="strict">{children}</Strict> : <>{children}</>;
}
