import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useState } from "react";
import { AppState } from "react-native";
import { api, NetworkError, originalShipping, refreshCarriers, shippingAreasSource } from "./api";
import { assignmentKey } from "./shippingReference";
import { shippingCall as runShipping, type ShippingPayload } from "../ui/shippingActions";
import type { Order, Snapshot } from "../domain/types";
import type { ShippingCompany, ShippingOp } from "../domain/shipping";

export function useShippingReferences(data: Snapshot | null | undefined, orders: Order[], refresh: number, opened: string | null, visible: boolean) {
  const [resume, invalidate] = useReducer((n: number) => n + 1, 0);
  const owner = data?.owner;
  const scope = data && assignmentKey(data.owner, data.captain.id, data.captain.warehouse_id, orders);
  const [areas, setAreas] = useState<{ scope: string; owner: string; count: number }>();
  const [list, setList] = useState<{ scope: string; rows: Record<string, ShippingCompany> }>();
  const shippingAreas = scope && areas?.scope === scope ? areas : undefined;
  const original = originalShipping();
  const active = Boolean(scope && (orders.length || shippingAreas?.count));
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") invalidate(); });
    return () => sub.remove();
  }, []);
  useLayoutEffect(() => {
    shippingAreasSource.invalidate();
    if (!scope || !owner) return;
    let live = true, received = false;
    const update = (result: { areas: unknown[] }) => {
      if (!live) return;
      received = true;
      setAreas({ owner, scope, count: result.areas.length });
    };
    const stop = shippingAreasSource.subscribe(update);
    // The preview has its own isolated API and does not publish to the live source.
    api.captainShippingSettings().then((result) => { if (!received) update(result); })
      .catch(() => { if (live && !received) setAreas(undefined); });
    return () => { live = false; stop(); };
  }, [scope, owner, refresh, resume]);
  useEffect(() => {
    if (!scope || !active || (!original && !visible && !opened)) return;
    let live = true, loading = false;
    const load = () => {
      if (loading || AppState.currentState === "background" || AppState.currentState === "inactive") return;
      loading = true;
      refreshCarriers();
      api.shippingCompanies().then((rows) => {
        if (live) setList({ scope, rows: Object.fromEntries(rows.map((c) => [c.id, c])) });
      }).catch((error) => {
        if (live) setList(previous => error instanceof NetworkError && previous?.scope === scope ? previous : undefined);
      }).finally(() => { loading = false; });
    };
    load();
    // Refresh a visible tracking link even if no delivery moved on this device.
    const timer = original ? undefined : setInterval(load, 60_000);
    return () => { live = false; clearInterval(timer); };
  }, [active, scope, refresh, resume, opened, visible, original]);
  const shippingCompanies = useMemo(() => scope && list?.scope === scope ? list.rows : {}, [scope, list]);
  const shippingCall = useCallback(async (id: string, op: ShippingOp, payload: ShippingPayload) => {
    if (op !== "receive_return" || originalShipping()) return runShipping(id, op, payload);
    const order = orders.find((o) => o.id === id);
    const company = shippingCompanies[order?.shipping_company_id ?? ""];
    if (!company || !payload.bearer) {
      invalidate();
      throw new Error("تعذّر تأكيد شركة الشحن. راجع المرتجع مجدداً.");
    }
    try {
      return await api.checkedReturn(id, company, payload.bearer, payload.loss ?? 0, payload.note);
    } catch (error) {
      invalidate();
      throw error;
    }
  }, [orders, shippingCompanies]);
  return { shippingAreas, shippingCompanies, shippingCall };
}
