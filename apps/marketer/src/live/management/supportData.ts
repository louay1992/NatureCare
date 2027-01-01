import { rpc } from "../api";

export type SupportKind = "seed" | "sellers" | "pieces" | "personal" | "active" | "delivery" | "own" | "contest" | "late" | "repeat";
export type SupportScope = { teamId: string; kind: SupportKind; days: number; productIds: string[] };
export type SupportBaseline = {
  base: number;
  max: number;
  period: string;
  from: string;
  to: string;
  assignees: { id: string; name: string }[];
};
export type SupportInput = SupportScope & {
  period: string;
  base: number;
  goal: number;
  assigneeId: string;
  action: string;
  minutes: number;
  requestId: string;
};
export type SupportPlan = SupportScope & {
  id: string;
  teamName: string;
  products: string[];
  assigneeId: string;
  assignee: string;
  authorId: string;
  author: string;
  action: string;
  base: number;
  goal: number;
  current: number;
  createdAt: string;
  dueAt: string;
  checkpointAt: string;
  measureAt: string;
  state: "open" | "started" | "done";
  note: string | null;
  complete: boolean;
  events?: { at: string; state: "started" | "done"; actor: string; note: string | null }[];
};

export const loadSupportBaseline = (scope: SupportScope, signal?: AbortSignal) =>
  rpc<SupportBaseline>("sales_support_baseline", {
    p_team: scope.teamId, p_kind: scope.kind, p_days: scope.days, p_products: scope.productIds,
  }, signal);

export const loadSupportPlans = (signal?: AbortSignal) =>
  rpc<SupportPlan[]>("sales_support_plans", {}, signal);

// Reuse the same requestId for retries after a lost response.
export const createSupportPlan = (input: SupportInput, signal?: AbortSignal) =>
  rpc<string>("sales_support_create", {
    p_team: input.teamId, p_kind: input.kind, p_days: input.days, p_products: input.productIds,
    p_period: input.period, p_base: input.base, p_goal: input.goal, p_assignee: input.assigneeId,
    p_action: input.action, p_minutes: input.minutes, p_request: input.requestId,
  }, signal);

export const updateSupportPlan = (id: string, state: "started" | "done", note: string, requestId: string, signal?: AbortSignal) =>
  rpc<void>("sales_support_update", {
    p_id: id, p_state: state, p_note: note, p_request: requestId,
  }, signal);
