// The fast deliveries as the app holds them: what is offered to him, what he accepted and until when, and whether he takes new offers. One
// reading serves the round's page, the order's page and the windows. While the live channel covers it, only a safety read is left.
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { followTasks, type OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { api } from "../services/api";
import { config } from "../services/config";
import { liveBus } from "../services/liveBus";
import { ring } from "../services/ring";
import { canAnswer, offeredIds, withAccepted, type FastJob } from "../domain/fast";

export type RapidOrders = ReadonlyMap<string, "offered" | "rapid">;
export type ExpressSnapshot = { areas: { id: string; name: string; close: number }[]; now: string; earned: number; jobs: FastJob[]; shift: { areas: string[]; until_at: string } | null };
export type FastDeliveries = {
  snapshot?: ExpressSnapshot; /** The server's clock less the phone's. */ offset: number; error: string; /** What is being saved now, by its name. */ busy: string; ready: boolean; disabled: boolean;
  jobs: FastJob[]; offers: FastJob[]; job: (order: string) => FastJob | undefined; answers: FastJob[]; rapid: RapidOrders; /** The orders that are only offered to him: none of them is his work yet. */ offered: string; /** The ringing card has the server's word that this one is his. */ take: (order: string) => void; /** Its time ended on the way and its amount is not put right yet. */ ended: (order: string) => boolean; run: (name?: string, data?: Record<string, unknown>) => Promise<boolean>;
};
/** What the customer asked for in his reply, and nobody has answered yet. */
export const asks = (reply?: OrderReply) => followTasks(reply!).filter((task) => !["unopened", "opened", "risk"].includes(task));

export function useExpress({ disabled, orderId, active = true, refresh }: {
  disabled?: boolean; /** One order alone, with its own rules. */ orderId?: string; /** It stands before his eyes: while it does not, only the live signals read it. */ active?: boolean;
  refresh?: () => void;
}): FastDeliveries {
  const [snapshot, setSnapshot] = useState<ExpressSnapshot>(), [offset, setOffset] = useState(0), [error, setError] = useState(""), [busy, setBusy] = useState(""), [accepted, take] = useState("");
  const version = useRef(0), lock = useRef(false);
  const run = async (name = "read", data: Record<string, unknown> = {}) => {
    if (config.quickPreview || disabled || lock.current) return false;
    const n = ++version.current;
    lock.current = name !== "read";
    if (lock.current) setBusy(name);
    // The phone is silent with his touch, and rings on if his answer was not recorded.
    const answered = name === "accept" ? "accepted" as const : name === "decline" ? "declined" as const : null;
    const settle = answered && ring.carry(String(data.order));
    try {
      const next = await api.express(name, name === "read" && orderId ? { order: orderId } : data);
      settle?.(answered);
      if (version.current !== n) return true;
      setOffset(Date.parse(next.now) - Date.now());
      setSnapshot(next);
      take("");
      setError("");
      // The live controller re-reads its digest: a shift shortens its safety check to the offer window.
      if (name === "shift") liveBus.emit("shift", null);
      else if (name !== "read") {
        // The list behind the order's page also needs the accepted or declined phase when the private channel is reconnecting.
        if (orderId) liveBus.emit("express", orderId);
        refresh?.();
      }
      return true;
    } catch (e) {
      settle?.(null);
      if (version.current === n) setError((e as Error).message);
      return false;
    } finally {
      if (version.current === n) { lock.current = false; setBusy(""); }
    }
  };
  const read = useEffectEvent(() => { void run(); });
  useEffect(() => {
    if (disabled || config.quickPreview) return;
    const first = active ? setTimeout(() => read(), 0) : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      if (timer !== undefined) clearTimeout(timer);
      if (!active) return;
      timer = setTimeout(() => { if (AppState.currentState === "active") read(); arm(); }, liveBus.period(orderId ? 15000 : 30000));
    };
    arm();
    const off = liveBus.on((kind, id) => { if (kind === "state") arm(); else if (kind === "express" && (!orderId || !id || id === orderId)) read(); });
    const listener = AppState.addEventListener("change", (state) => { if (state === "active" && active && !liveBus.covered()) read(); });
    return () => { if (first !== undefined) clearTimeout(first); if (timer !== undefined) clearTimeout(timer); off(); listener.remove(); };
  }, [disabled, orderId, active]);
  // The reception ends by itself: the page says so at that moment.
  const until = snapshot?.shift?.until_at;
  useEffect(() => {
    if (!until || disabled) return;
    const t = setTimeout(() => read(), Math.min(2 ** 31 - 1, Math.max(1200, Date.parse(until) - offset - Date.now() + 200)));
    return () => clearTimeout(t);
  }, [until, offset, disabled]);
  // Its time ends on the way: the amount goes back to the ordinary one at that moment, and he need not ask for it. If it does not arrive he has a button.
  const [past, setPast] = useState(""), ends = (snapshot?.jobs ?? []).filter((job) => job.phase === "moving").sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0], end = ends ? `${ends.id}|${ends.due}` : "";
  const settle = useEffectEvent((order: string) => { setPast(order); void run("refresh", { order }); });
  useEffect(() => {
    if (!end || disabled || orderId) return;
    const [order, due] = end.split("|"), t = setTimeout(() => settle(order), Math.min(2 ** 31 - 1, Math.max(0, Date.parse(due) - offset - Date.now()) + 1200));
    return () => clearTimeout(t);
  }, [end, offset, disabled, orderId]);
  const jobs = useMemo(() => withAccepted((snapshot?.jobs ?? []).filter((job) => !orderId || job.id === orderId), accepted), [snapshot, orderId, accepted]);
  const rapid = useMemo(() => {
    const now = new Map<string, "offered" | "rapid">();
    for (const job of jobs) if (job.phase === "offered") now.set(job.id, "offered"); else if (job.phase === "accepted" || job.phase === "moving") now.set(job.id, "rapid");
    return now;
  }, [jobs]);
  return {
    snapshot, offset, error, busy, disabled: !!disabled, ended: (order) => past === order && jobs.some((job) => job.id === order && job.phase === "moving"), ready: !!snapshot?.shift?.areas.length && !disabled, jobs, rapid, run, take, offered: offeredIds(jobs),
    offers: jobs.filter(canAnswer), job: (order) => jobs.find((job) => job.id === order), answers: jobs.filter((job) => job.response && asks(job.response).length > 0),
  };
}
