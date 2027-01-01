import type { Catalog, Profile } from "../model";
import type { PickupPreference } from "../storefront/fulfilment";
import type { SalesMovement, SalesQuery } from "./statementData";

export type Area = "teams" | "people" | "orders" | "follow";
export type Start = Area | "statement" | "parts" | "invite" | "inbox" | "insights" | "pickups" | "summary";
export type Page =
  | { k: Area; teamId?: string; initialOrder?:number }
  | { k: "statement"; filter?: SalesQuery }
  | { k: "movement"; row: SalesMovement }
  | { k: "thread"; teamId: string; peerId: string; name: string }
  | { k: "parts" | "invite" | "inbox" | "insights" | "pickups" | "summary" | "ranks" | "pending" };
export type Entry = { open: (start: Start) => Promise<boolean>; manager: boolean };
export type EntryOptions = {
  owner: string;
  profile: Profile;
  enabled: boolean;
  hidden: boolean;
  hide?: (hidden: boolean) => void;
  locked: boolean;
  requirePayout: boolean;
  onChange: () => void;
  personal?: () => void;
  services?: () => void;
  preference: PickupPreference;
  catalog: Catalog;
};
export type Destination = EntryOptions & { start: Start; close: () => void };
export type MetricsProps = {
  balance?: number; points?: number; entry: Entry; masked: boolean; loading: boolean;
  openPoints?: () => void; pickups: () => void;
};
