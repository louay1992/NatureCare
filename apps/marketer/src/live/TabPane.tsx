import React, { memo, type ReactNode } from "react";
import { View } from "react-native";

/** A tab's screen. It stays mounted while hidden, so its scroll, filters and search survive moving around, but it is not
 *  re-rendered while it stays hidden: a change in the app's root (a category chosen, the cart, a sheet) no longer
 *  re-renders every hidden tab (about 1,700 components; performance review, 6 December 2026). It renders once on the way
 *  out (so it can say it is no longer on screen) and again, with everything current, when it shows. */
export const TabPane = memo(function TabPane({ shown, children }: { shown: boolean; children: ReactNode }) {
  return <View style={{ flex: 1, display: shown ? "flex" : "none" }}>{children}</View>;
}, (previous, next) => !previous.shown && !next.shown);
