import { rpc } from "../api";

// Role and assignments come from the session, never URL parameters or persisted account state.
export type SalesIdentity = {
  userId: string;
  role: "general" | "manager" | "supervisor";
  name: string;
  ownTeam: { id: string; name: string; number: number } | null;
  teamCount: number;
  referralCode: string | null;
};

export type ScopeProduct = {
  id: string;
  name: string;
  quantity: number;
  sales: number;
  personalQuantity: number;
  personalSales: number;
};

export type ScopePeriod = {
  sales: number;
  delivered: number;
  orders: number;
  active: number;
  contests: number;
  personal: number;
  privateDelivered: number;
  products: ScopeProduct[];
};

export type ScopeTeam = {
  id: string;
  number: number;
  name: string;
  kind: "own" | "direct" | "via";
  supervisorId: string | null;
  supervisorName: string | null;
  managerId: string | null;
  managerName: string | null;
  members: number;
  open: number;
  late: number;
  lastDelivery: string | null;
  current: ScopePeriod;
  previous: ScopePeriod;
};

export type SalesScope = Pick<SalesIdentity, "userId" | "role" | "name"> & {
  days: number;
  from: string;
  to: string;
  teams: ScopeTeam[];
};

export type ScopeOrder = {
  id: string;
  number: number;
  teamId: string;
  teamName: string;
  marketer: string | null;
  createdAt: string;
  deliveredAt: string | null;
  status: string;
  amount: number;
  late: boolean;
  products: { id: string; name: string; quantity: number }[];
};

export type SalesOrderCursor = { asOf: string; at: string; id: string };
export type SalesOrderQuery = {
  days?: number;
  state?: "all" | "open" | "late" | "delivered" | "cancelled";
  teamId?: string | null;
  search?: string;
  cursor?: SalesOrderCursor | null;
};
export type SalesOrderPage = { rows: ScopeOrder[]; total: number; sales: number; next: SalesOrderCursor | null };

export const loadSalesIdentity = (signal?: AbortSignal) =>
  rpc<SalesIdentity | null>("sales_workspace_identity", {}, signal);

export const loadSalesScope = (days = 30, signal?: AbortSignal) =>
  rpc<SalesScope | null>("sales_workspace_metrics", { p_days: days }, signal);

export const loadSalesOrders = (opts: SalesOrderQuery = {}, signal?: AbortSignal) =>
  rpc<SalesOrderPage>("sales_workspace_orders", {
    p_days: opts.days ?? 30,
    p_state: opts.state ?? "all",
    p_team: opts.teamId ?? null,
    p_search: opts.search?.trim() || null,
    p_as_of: opts.cursor?.asOf ?? null,
    p_before: opts.cursor?.at ?? null,
    p_before_id: opts.cursor?.id ?? null,
  }, signal);
