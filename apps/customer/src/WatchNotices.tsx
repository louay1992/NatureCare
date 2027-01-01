import React, { useEffect, useMemo, useSyncExternalStore } from "react";
import { Platform, Pressable, View } from "react-native";
import { useToast } from "@naturecare/ui/src/Toast";
import { useUITheme } from "@naturecare/ui/src/theme";
import { money, piecesText, savedAt } from "./format";
import { observeWatches, readWatches, MAX_WATCHES, watchKey, type Watch, type WatchArea } from "./WatchModel";
import type { OpenStore } from "./model";
import type { Route } from "./route";
import { T, rtlRow } from "./ui";

// The sign-out cleanup already removes notices.*. Never mix this local list with
// customer_notices, its unread count, or any browser push subscription.
const KEY = "naturecare.customer.notices.watch.v1";
const listeners = new Set<() => void>();
const publish = () => listeners.forEach(fn => fn());
function subscribe(fn: () => void) {
  listeners.add(fn);
  const update = (e: StorageEvent) => { if (e.key === KEY || e.key == null) fn(); };
  if (typeof window !== "undefined") window.addEventListener?.("storage", update);
  return () => {
    listeners.delete(fn);
    if (typeof window !== "undefined") window.removeEventListener?.("storage", update);
  };
}
function snapshot() {
  try { return Platform.OS === "web" ? window.localStorage.getItem(KEY) : null; }
  catch { return null; }
}
const none = () => null;
function write(list: Watch[], before: string | null) {
  try {
    if (before !== snapshot()) return false;
    if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list));
    else window.localStorage.removeItem(KEY);
    publish();
    return true;
  } catch { return false; }
}
export function useWatches() {
  const raw = useSyncExternalStore(subscribe, snapshot, none);
  const list = useMemo(() => readWatches(raw), [raw]);
  const toast = useToast();
  const change = (w: Watch, remove: boolean) => {
    const rest = list.filter(row => watchKey(row) !== watchKey(w));
    if (!remove && rest.length >= MAX_WATCHES) {
      toast.show({ title: "أوقف أحد التنبيهات السابقة لإضافة تنبيه جديد.", meaning: "info" });
      return;
    }
    if (!write(remove ? rest : [w, ...rest], raw)) {
      toast.show({ title: "تعذّر تعديل التنبيه على هذا الجهاز. حاول مجدداً.", meaning: "info" });
      publish();
      return;
    }
    toast.show({ title: remove ? "أوقفنا التنبيه" : "حفظنا التنبيه على هذا الجهاز", meaning: "info" });
  };
  return { list, change };
}
const productRoute = (w: Watch): Route => ({ kind: "product", code: w.code, id: w.id, ...(w.option ? { option: w.option } : {}), view: {} });
export const watchTitle = (w: Watch) => w.kind === "quantity" ? "توفّر كمية العرض" : w.kind === "price" ? "انخفاض السعر" : "عودة التوفّر";
const target = (w: Watch) => w.kind === "price" ? "أقل من " + money(w.target) : w.kind === "quantity" ? piecesText(w.target) : "";

/** Read only the existing verified store snapshot, including on a return to this
 * area. No poll, simulated delivery or account event. A stale read cannot fire. */
export function useWatchNotices(store: OpenStore | null, area: WatchArea | null, go: (to: Route) => void) {
  const toast = useToast();
  const raw = useSyncExternalStore(subscribe, snapshot, none);
  const id = area?.area;
  useEffect(() => {
    if (!raw || !store || !id || store.stockArea !== id || store.store.code === "PREVIEW" || Platform.OS !== "web") return;
    const check = () => {
      if (typeof document === "undefined" || document.hidden || snapshot() !== raw) return;
      const list = readWatches(raw);
      const { rows, alerts } = observeWatches(list, store, id);
      if (rows === list || !write(rows, raw) || !alerts.length) return;
      const first = alerts[0];
      toast.show({
        title: alerts.length > 1 ? "تحديثات على تنبيهات المنتجات" : watchTitle(first),
        message: first.name + " · " + first.place, meaning: "info",
        action: { label: alerts.length > 1 ? "عرض الكل" : "عرض المنتج",
          onPress: () => go(alerts.length > 1 ? { kind: "notices" } : productRoute(first)) }
      });
    };
    check();
  }, [store, id, go, toast, raw]);
}

export function WatchList({ go }: { go: (to: Route) => void }) {
  const { list, change } = useWatches();
  const theme = useUITheme();
  if (!list.length) return null;
  return <View testID="product-watches" style={{ gap: 8, paddingVertical: 10 }}>
    <T accessibilityRole="header" size={17} bold>تنبيهات المنتجات</T>
    <T size={13} color={theme.inkSoft}>تُراجع عند فتح المتجر والمنطقة على هذا الجهاز. لا تُرسل خارج المتجر.</T>
    {list.map(w => <View key={watchKey(w)} style={[rtlRow, { gap: 8, padding: 12, backgroundColor: theme.surfaceAlt, borderRadius: theme.radius.lg }]}>
      <Pressable accessibilityRole="button" onPress={() => go(productRoute(w))} style={{ flex: 1, gap: 3, minHeight: 44 }}>
        <T size={15} bold>{w.name}</T>
        <T size={13} color={theme.inkSoft}>{w.shop} · {w.place}</T>
        <T size={13} bold color={w.ended ? theme.inkSoft : theme.brand}>
          {w.ended ? "تغيّر العرض أو انتهى" : [watchTitle(w),target(w)].filter(Boolean).join(" · ")}
        </T>
        {!!w.at && <T size={12} color={theme.inkSoft}>تحقّق الشرط {savedAt(new Date(w.at).toISOString())}</T>}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={"إلغاء تنبيه " + w.name + " · " + w.place} onPress={() => change(w,true)}
        style={{ minWidth: 48, minHeight: 44, justifyContent: "center" }}><T size={14} bold color={theme.brand}>{w.at || w.ended ? "إزالة" : "إيقاف"}</T></Pressable>
    </View>)}
  </View>;
}
