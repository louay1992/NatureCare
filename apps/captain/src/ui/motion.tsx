// The list of a page: where he left it, room above the bar, and the pull that brings fresh data.
import React from "react";
import { Platform, View } from "react-native";
import * as Haptics from "expo-haptics";
import { UiContext } from "./primitives";
import { PageList } from "@naturecare/ui";

const native = Platform.OS !== "web";

export interface Refresh {
  refreshing: boolean;
  onRefresh: () => void;
}

/** Wraps a page's list: it is brought back to where he left it, ends above the bar, and is drawn down for fresh data (when the page can fetch). */
export function Pull({ refresh, children }: { refresh?: Refresh; children: React.ReactElement<any> }) {
  const { prefs } = React.useContext(UiContext);
  const armed = () => { if (prefs.haptics && native) void Haptics.selectionAsync().catch(() => {}); };
  if (children.type === View) return children;
  return <PageList refresh={refresh ? { ...refresh, onArmed: armed } : undefined}>{children}</PageList>;
}
