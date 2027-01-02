// The record of a delivery, from the finger to the server's answer. A delivery is sent once. When its answer does not come, nothing is guessed:
// the order says so wherever it stands, he takes no money for it, and one press asks the server what became of it.
import { useRef, useState } from "react";
import { custodyOf } from "../domain/order-page";
import type { Order, Snapshot } from "../domain/types";
import { api, NetworkError } from "../services/api";
import type { Done } from "./stop";
import type { HandBook } from "./useHands";

type Mutate = <T>(work: () => Promise<T>, afterCommit?: (snapshot: Snapshot) => Snapshot, touched?: { kind: "order"; id: string }) => Promise<T>;
export function useDelivery({ owner, captain, balance, hands, mutate, reread, onDone }: {
  owner?: string; captain?: string; balance?: number; hands: HandBook; mutate: Mutate; /** Reads everything again. */ reread: () => Promise<unknown>; onDone: (order: Order) => void;
}) {
  const [sending, setSending] = useState<{ id: string; how: "busy" | "checking" } | null>(null), [problem, setProblem] = useState<{ id: string; text: string } | null>(null), [done, setDone] = useState<{ owner?: string; orders: Record<string, Done> }>({ orders: {} }), flight = useRef(false);
  const recorded = (o: Order, at: string, owed?: number) => (snap: Snapshot): Snapshot => ({ ...snap, orders: snap.orders.map((x) => (x.id === o.id ? { ...x, status: "delivered", delivered_at: at, ...(owed === undefined ? null : { owed_amount: owed }) } : x)) });
  const finish = (o: Order, at: string, owed?: number, was?: number) => {
    setDone((all) => ({ owner, orders: { ...(all.owner === owner ? all.orders : {}), [o.id]: { was, change: custodyOf(o, owed), at } } }));
    hands.drop(o.id); setProblem(null); onDone({ ...o, status: "delivered", delivered_at: at });
  };
  /** What became of it. True when the server holds it as delivered. */
  const look = async (o: Order) => {
    const seen = captain ? await api.order(o.id, captain) : null;
    if (seen?.status !== "delivered") return false;
    const at = seen.delivered_at ?? new Date().toISOString(), owed = seen.owed_amount == null ? undefined : Number(seen.owed_amount);
    await mutate(async () => null, recorded(o, at, owed)).catch(() => {});
    finish(o, at, owed);
    void reread().catch(() => {});
    return true;
  };
  const once = async (id: string, how: "busy" | "checking", work: () => Promise<void>) => {
    if (flight.current) return;
    flight.current = true; setSending({ id, how }); setProblem(null);
    try { await work(); } finally { flight.current = false; setSending(null); }
  };
  const deliver = (o: Order) => once(o.id, "busy", async () => {
    let went = false, at = "", owed: number | undefined;
    hands.set(o.id, { sent: new Date().toISOString() });
    try {
      await mutate(async () => {
        went = true;
        const answer = await api.deliver(o.id, o.content_revision, "", Number(o.total));
        at = answer.delivered_at ?? new Date().toISOString(); owed = answer.owed;
      }, (snap) => recorded(o, at, owed)(snap), { kind: "order", id: o.id });
      finish(o, at, owed, balance);
    } catch (e) {
      // The server recorded it, and only what follows here failed.
      if (at) { finish(o, at, owed, balance); void reread().catch(() => {}); return; }
      if (went && e instanceof NetworkError) return;
      // Refused, or refused with the order as it is now: the order itself says which.
      if (went && (await look(o).catch(() => false))) return;
      hands.set(o.id, { sent: undefined });
      setProblem({ id: o.id, text: (e as Error).message });
      if (went) void reread().catch(() => {});
    }
  });
  const check = (o: Order, say: (text: string) => void) => once(o.id, "checking", async () => {
    try {
      if (await look(o)) return;
      hands.set(o.id, { sent: undefined });
      setProblem({ id: o.id, text: "لم يصل التسليم إلى الخادم. راجع المبلغ والكيس، ثم سجّله من جديد." });
      void reread().catch(() => {});
    } catch { say("ما زال الاتصال ضعيفاً. لا تحصّل مرة ثانية، وأعد التحقق بعد قليل."); }
  });
  return { sending, problem, clear: () => setProblem(null), done: (id: string) => (done.owner === owner ? done.orders[id] : undefined), deliver, check };
}
export type Delivery = ReturnType<typeof useDelivery>;
