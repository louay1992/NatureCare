import React from "react";
import { View } from "react-native";
import { touch } from "../../design/tokens";
import type { Catalog } from "../model";
import type { Group } from "./priceGroups.ts";
import type { Start } from "./PricingRoom";
import type { Origin } from "./Window";

export type CustomerStart = Start | Exclude<Group, "priced">;
export type OpenPricing = (start: CustomerStart, origin?: Origin) => void;
/** Every answer of the server moves the saved profits the rest of the app shows. */
export type Profits = (saved: Record<string, number>) => void;

const status = () => import("./CustomerStatus");
const CustomerStatus = React.lazy(() => status().then(m => ({ default: m.CustomerStatus })));
const SavedLine = React.lazy(() => status().then(m => ({ default: m.SavedLine })));
const waiting = <View style={{ minHeight: touch }} />;

export const CustomerPricing = React.memo(function CustomerPricing({ supervisor, ...line }: {
  owner: string; catalog: Catalog; supervisor: boolean; offline: boolean; onOpen: OpenPricing; onProfits: Profits;
}) {
  return <React.Suspense fallback={waiting}>
    <CustomerStatus {...line} supervisor={supervisor} />
  </React.Suspense>;
});

/** Her saved profit for this piece, read-only: the amount, its pin, and the way to change it. */
export const SavedPrice = (props: { owner: string; sku: string; max: number; deal: boolean; onOpen: OpenPricing; onProfits: Profits }) =>
  <React.Suspense fallback={waiting}><SavedLine {...props} /></React.Suspense>;
