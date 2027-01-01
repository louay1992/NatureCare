import { useCallback, useEffect, useRef, useState } from "react";
import { AccountError, inTime, rpc, type Places } from "../account";
import type { AreaApi } from "../area";

export type Address = { id: string; kind: "home" | "work" | "other"; label: string; province: string; provinceName: string;
  area: string; areaName: string; detail: string; building: string; floor: string; apartment: string };
type Book = { entries: Address[]; revision: number };
type Data = { key: string; book: Book };
export const locate = (places: Places | null, x?: Address | null) =>
  places?.provinces.find(p => p.id === x?.province)?.areas.find(a => a.id === x?.area);
export const describe = (x: Address) => [x.provinceName, x.areaName, x.detail, x.building && "بناء " + x.building,
  x.floor && "الطابق " + x.floor, x.apartment && "شقة " + x.apartment].filter(Boolean).join("، ");

// No private address in localStorage, history or the guest catalogue. Only the coarse delivery zone is shared with the shelves.
export function useBook(user: string | null, code: string, linked: boolean, area: AreaApi) {
  const key = [user, code, linked].join(":");
  // In memory only. Never write unsaved addresses to the device or a different login.
  const [draft, setDraft] = useState<{key:string;address:Address}>();
  const [data, set] = useState<Data>();
  const [choice, select] = useState<{ key: string; id: string; door: boolean }>();
  const [error, fail] = useState("");
  const [busy, saving] = useState(false);
  const guard = useRef(0);
  const invalidate = useCallback(() => ++guard.current, []);
  const reload = useCallback(async () => {
    const n = invalidate();
    setDraft(d => d?.key === key ? d : undefined);
    fail(""); set(undefined); saving(false);
    if (!user) { select(undefined); return; }
    try {
      const book = await inTime(rpc<Book>("customer_address_book", { p_user: user }));
      if (guard.current === n) set({ key, book });
    } catch { if (guard.current === n) fail("تعذّر تحميل عناوينك. تحقّق من الاتصال وأعد المحاولة."); }
  }, [user, key, invalidate]);
  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => { if (alive) return reload(); });
    return () => { alive = false; invalidate(); };
  }, [reload, invalidate]);
  const current = data?.key === key ? data : null;
  const entries = current?.book.entries ?? [];
  const zones = linked ? area.zones : (area.places && { door_fee: 0, provinces: area.places.provinces.map(p => ({
    ...p, areas: p.areas.map(a => ({ ...a, shipping_company: a.shipping_company ?? undefined, door: false, served: a.served && a.fee !== null, fee: a.fee ?? 0 })),
  })) }) ?? null;
  const selected = (choice?.key === key && entries.find(x => x.id === choice.id)) || entries[0] || null;
  const chosenZone = locate(zones, selected);
  // Keep her explicit request across the transition to checkout. The checkout verifies it independently.
  const door = !!(choice?.key === key && selected?.id === choice.id && choice.door);
  const { choose } = area;
  useEffect(() => {
    if (selected) choose({ province: selected.province, area: selected.area, name: selected.areaName, provinceName: selected.provinceName });
  }, [choose, selected]);
  const commit = async (rows: Address[]) => {
    if (!user || !current || busy) return false;
    const token = invalidate();
    saving(true); fail("");
    try {
      const book = await inTime(rpc<Book>("customer_address_book", { p_user: user, p_revision: current.book.revision, p_entries: rows }));
      if (token !== guard.current) return false;
      set({ ...current, book });
      if (!book.entries.length) { choose(null); select(undefined); }
      return true;
    } catch (e) {
      if (token !== guard.current) return false;
      if (e instanceof AccountError && e.code === "ADDRESS_REVISION") {
        await reload();
        fail("تغيّرت العناوين على جهاز آخر. راجع القائمة المحدّثة قبل إعادة التعديل.");
      } else fail("تعذّر حفظ التعديل. تحقّق من المنطقة والاتصال ثم أعد المحاولة.");
      return false;
    } finally { if (guard.current === token) saving(false); }
  };
  const coarse=area.chosen ? {area:area.chosen.area,areaName:area.chosen.name,province:area.chosen.province,provinceName:area.chosen.provinceName}:{};
  return { entries, selected, zones, chosenZone, coarse,
    draft:draft?.key===key?draft.address:undefined,
    remember:(address?:Address)=>{setDraft(address?{key,address}:undefined);}, coverageFailed: area.failed, busy, door, ready: !!current, commit,
    error: error || (area.failed ? "تعذّر تحميل مناطق التوصيل. تحقّق من الاتصال وأعد المحاولة." : ""),
    reload: () => { if (area.failed) area.retry(); if (error || !current) return reload(); },
    pick: (id: string, useDoor: boolean) => select({ key, id, door: useDoor }) };
}
export type BookApi = ReturnType<typeof useBook>;
