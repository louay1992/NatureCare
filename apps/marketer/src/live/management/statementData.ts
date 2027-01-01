import { rpc } from "../api";

// Each index is a share credited to the signed-in person, never a current team's turnover.
export type SalesSource = 0 | 1 | 2 | 3; // personal, supervision, direct, via another manager
export type SalesKind = "profit" | "return" | "hold" | "release" | "paid" | "deposit" | "bonus" | "deduct" | "adjust";
export type SalesMovement = {
  uid: string;
  at: string;
  kind: SalesKind;
  rawKind: string;
  source: SalesSource | null;
  delta: number;
  before: number;
  after: number;
  ref: string;
  order: number | null;
  orderId: string | null;
  teamId: string | null;
  teamNumber: number | null;
  team: string | null;
  supervisor: string | null;
  route: string | null;
  customer: string | null;
  reason: string | null;
  original: string | null;
  base: number | null;
  face: number;
  fee: number | null;
};
export type SalesStatement = {
  available: number;
  held: number;
  book: number;
  sums: SalesTotals;
  role?: "general" | "manager" | "supervisor";
  filtered?: boolean;
  period: {
    from: string; to: string; open: number; close: number; plus: number; minus: number;
    heldOpen?: number; heldClose?: number; heldIn?: number; heldOut?: number; sums?: SalesTotals;
  };
  count: number;
  delta: number;
  rows: SalesMovement[];
  next: string | null;
  asOf: string;
};
export type SalesQuery = {
  from?: string;
  to?: string;
  limit?: number;
  before?: string | null;
  asOf?: string | null;
  source?: SalesSource | null;
  teamId?: string | null;
  kind?: SalesKind | "payout" | null;
  query?: string;
  uid?: string;
  asc?: boolean;
};

// Keep asOf for subsequent pages. On a changed statement the server asks for a fresh read.
export function readSalesStatement(params: SalesQuery = {}, signal?: AbortSignal): Promise<SalesStatement> {
  return rpc<SalesStatement>("sales_manager_statement", { p_filter: params }, signal);
}

export type SalesTotals = [number, number, number, number];
export type SalesInsights = {
  days: 7 | 14 | 30;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  available: number;
  current: SalesTotals;
  previous: SalesTotals;
  teams: {
    teamId: string;
    teamNumber: number;
    team: string;
    supervisor: string | null;
    source: 2 | 3;
    net: number;
    previous: number;
    orders: number;
  }[];
  pending: {
    order: number;
    orderId: string;
    teamId: string | null;
    team: string | null;
    source: SalesSource;
    amount: number;
    awaitingCarrier: boolean;
  }[];
};

export function readSalesInsights(days: 7 | 14 | 30 = 30, signal?: AbortSignal): Promise<SalesInsights> {
  return rpc<SalesInsights>("sales_manager_insights", { p_days: days }, signal);
}
