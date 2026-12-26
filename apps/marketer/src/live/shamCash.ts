import type { TsaIntent } from "@naturecare/ui/src/shamCash";
import { rpc } from "./api";
import { vault } from "./vault";

export type DepositList = { courier_open?: boolean; enabled: boolean; items: TsaIntent[] };
export const payments = {
  storage: vault,
  async deposits() {
    const data = await rpc<DepositList>("tsa_payment", { p_action: "list", p_input: {} });
    return { courier_open: data?.courier_open, enabled: data?.enabled === true, items: (data?.items ?? []).filter(i => i.kind === "deposit") };
  },
  request(action: "get" | "sent" | "forgot" | "cancel", input: { id: string; tx?: string } | { order_id: string }) {
    return rpc<TsaIntent | null>("tsa_payment", { p_action: action, p_input: input });
  },
  create(input: { id: string; kind: "sale" | "deposit"; amount: number; order_id?: string }) {
    return rpc<TsaIntent>("tsa_payment", { p_action: "create", p_input: input });
  },
};
