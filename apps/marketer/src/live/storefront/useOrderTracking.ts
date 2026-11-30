import { useEffect, useMemo, useState } from "react";
import { client } from "../api";
import { tracking } from "../tracking";
import type { Order } from "../model";
import { readOrderTracking, trackingFromOrders, visibleTracking, type OrderTracking } from "./orderTracking";

export function useOrderTracking(owner: string, orders: Order[], revision: number, offline: boolean) {
  const [feed, setFeed] = useState<{ owner: string; rows: OrderTracking[] }>();
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const expiry = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(expiry);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void client.rpc("marketer_live_orders").abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error || !data || !Array.isArray(data.orders) || !Number.isFinite(Date.parse(data.as_of))) { setFailed(true); return; }
      const rows = readOrderTracking(data.orders);
      setFeed({ owner, rows }); setFailed(false);
      void tracking.sync(owner, rows, data.as_of).catch(() => {});
    }).then(undefined, () => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [owner, revision]);
  const rows = useMemo(() => visibleTracking(feed?.owner === owner ? feed.rows : failed ? trackingFromOrders(orders) : [], now), [feed, orders, owner, failed, now]);
  return { rows, stale: offline || failed };
}
