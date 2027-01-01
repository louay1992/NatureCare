// The native storefront already routes to order tracking from its own navigation.
import React, { type ReactNode } from "react";
import type { AccountState } from "../useAccount";

export function OrderStripProvider({ children }: {
  children: ReactNode; code: string; account: AccountState | null;
  openOrder: (id: string) => void; chat?: () => void;
}) {
  return <>{children}</>;
}

export function OrderStrip(_props: { code: string }) {
  return null;
}
