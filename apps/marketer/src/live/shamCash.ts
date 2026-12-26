import type { TsaIntent } from "@naturecare/ui/src/shamCash";
import { client, rpc } from "./api";
import { sellerTopic } from "./liveNetwork";
import { liveTransport } from "./realtime";
import { vault } from "./vault";

export type DepositList = { courier_open?: boolean; enabled: boolean; items: TsaIntent[] };
export const payments = {
  storage: vault,
  watch(invalidate: () => void) {
    let member: ReturnType<typeof liveTransport.join> | undefined;
    let closed = false;
    function change(id?: string) {
      if (closed) return;
      const topic = sellerTopic(id);
      if (member && member.topic === topic) return;
      if (member) liveTransport.leave(member);
      member = topic ? liveTransport.join(topic, {
        status(state) { if (state === "SUBSCRIBED") invalidate(); },
        signal(event) { if (event.kind === "tsa") invalidate(); },
        presence() {},
      }) : undefined;
    }
    // Supabase supplies INITIAL_SESSION as well as sign-in, refresh and logout.
    const { data } = client.auth.onAuthStateChange((_event, session) => change(session?.user.id));
    return () => {
      closed = true;
      data.subscription.unsubscribe();
      if (member) liveTransport.leave(member);
    };
  },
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
