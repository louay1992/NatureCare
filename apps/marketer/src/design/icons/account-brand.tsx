// The account and preference names of BrandIcon (brief §8). BrandIcon.tsx sends these names here; «كلاسيكي» never
// reaches this file (it renders the call site's `classic` icon untouched).
import React from "react";
import type { RowEntrance, WhenSeen } from "./rows";
import type { AlertState, LogoutPhase, RefreshState } from "./account-states";
import { WalletIcon } from "./WalletIcon";
import { ReceiptIcon } from "./ReceiptIcon";
import { ProfileIcon } from "./ProfileIcon";
import { PeopleIcon } from "./PeopleIcon";
import { AlertsIcon } from "./AlertsIcon";
import { PaletteIcon } from "./PaletteIcon";
import { SlidersIcon } from "./SlidersIcon";
import { GridIcon } from "./GridIcon";
import { RefreshIcon } from "./RefreshIcon";
import { LogoutIcon } from "./LogoutIcon";
import { ChevronGlyph } from "./SupportIcons";
import { EyeGlyph } from "./EyeIcon";
import { GiftIcon, TrendIcon } from "./ExtraIcons";

/** From the row stage (rows.tsx): the entrance of this visit, the starting pose, and when the row is on screen. */
type RowStageProps = { entrance?: RowEntrance; pre?: boolean; seen?: WhenSeen };
export type AccountIconOptions = RowStageProps & (
  | { name: "wallet"; balance?: number; hidden?: boolean }
  | { name: "receipt" }
  | { name: "profile"; secured?: boolean }
  | { name: "customers"; customers?: readonly string[] }
  | { name: "orderAlerts"; state: AlertState }
  | { name: "palette"; theme: string; dot: number }
  | { name: "sliders"; options?: Record<string, unknown> }
  | { name: "grid" }
  | { name: "amounts"; closed: boolean }
  | { name: "refresh"; state: RefreshState }
  | { name: "logout"; phase?: LogoutPhase; seq?: number }
  | { name: "chevron" }
  | { name: "gift" }
  | { name: "trend" }
);
const names = new Set(["wallet", "receipt", "profile", "customers", "orderAlerts", "palette", "sliders", "grid", "amounts", "refresh", "logout", "chevron", "gift", "trend"]);
export const isAccountIcon = (props: { name: string }): props is AccountIconOptions => names.has(props.name);

type Common = { size?: number; color: string; pressed?: boolean; halo: string; testID?: string };

export function AccountBrandIcon(props: AccountIconOptions & Common) {
  const { size = 20, color, pressed, halo, entrance, pre, seen } = props;
  const row = { size, color, pressed, halo, entrance, pre, seen, testID: props.testID ?? `brand-icon-${props.name}` };
  switch (props.name) {
    case "wallet": return <WalletIcon {...row} balance={props.balance} hidden={props.hidden} />;
    case "receipt": return <ReceiptIcon {...row} />;
    case "profile": return <ProfileIcon {...row} secured={props.secured} />;
    case "customers": return <PeopleIcon {...row} customers={props.customers} />;
    case "orderAlerts": return <AlertsIcon {...row} state={props.state} />;
    case "palette": return <PaletteIcon {...row} theme={props.theme} dot={props.dot} />;
    case "sliders": return <SlidersIcon {...row} options={props.options} />;
    case "grid": return <GridIcon {...row} />;
    case "amounts": return <EyeGlyph closed={props.closed} size={size} color={color} halo={halo} pressed={pressed} entrance={entrance} pre={pre} testID={row.testID} />;
    case "refresh": return <RefreshIcon {...row} state={props.state} />;
    case "logout": return <LogoutIcon {...row} phase={props.phase} seq={props.seq} />;
    case "chevron": return <ChevronGlyph size={size} color={color} pressed={pressed} testID={row.testID} />;
    case "gift": return <GiftIcon {...row} />;
    case "trend": return <TrendIcon {...row} />;
  }
}
