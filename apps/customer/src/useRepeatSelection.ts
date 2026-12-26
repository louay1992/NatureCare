import { useEffect, useMemo, useState } from "react";
import { quoteOrder } from "./account";
import { readCart, type Cart } from "./cart";
import { sameItems } from "./checkout";
import { onOtherTab } from "./device";
import { repeatInfo, repeatItems, repeatKey, repeatQuote, type ReorderLine, type ReorderOk } from "./reorder";
import { cartStorageKey, load } from "./storage";
import { useStore } from "./useStore";

/** A read-only view of the existing cart. No writes or cart synchronisation occur while comparing. */
export function useRepeatSelection(base: ReorderOk, pricing: boolean) {
  const code = base.store.code ?? "";
  const { state } = useStore(code, true);
  const store = state.phase === "ready" && state.read.status === "open" ? state.read : null;
  const [cart, setCart] = useState<Cart | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () => void load(cartStorageKey(code)).then(raw => { if (alive) setCart(readCart(raw, code)); });
    read();
    const stop = onOtherTab(cartStorageKey(code), read);
    return () => { alive = false; stop(); };
  }, [code]);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [attempt, setAttempt] = useState(0);
  const items = useMemo(() => repeatItems(base.request?.items ?? [], selected), [base, selected]);
  const changed = !sameItems(items, base.request?.items ?? []);
  const [response, setResponse] = useState<{ items: typeof items; answer?: ReorderOk; error?: string; attempt: number } | null>(null);
  const current = response?.items === items && response.attempt === attempt ? response : null;
  useEffect(() => {
    if (pricing || !changed || !items.length || !code) return;
    let alive = true;
    const failed = (error: string) => { if (alive) setResponse({ items, error, attempt }); };
    const timer = setTimeout(() => {
      const { province, area, options } = base.request;
      void quoteOrder(code, province, area, items, options).then(q => {
        if (!alive) return;
        const answer = q.status === "ok" ? repeatQuote(base, items, q) : null;
        if (answer) setResponse({ items, answer, attempt });
        else if (q.status === "needs_order_profit") failed("العرض يحتاج منتجات أكثر. عدّل الكمية وأعد المحاولة.");
        else if (q.status === "paused" || q.status === "closed") failed("المعرض لا يستقبل طلبات جديدة الآن.");
        else failed("تعذّر توفير هذه الكمية في منطقتك. قلّل العدد أو غيّر المنطقة.");
      }).catch(() => failed("تعذّر تحديث الأسعار. تأكّد من الاتصال وأعد المحاولة."));
    }, 350);
    return () => { alive = false; clearTimeout(timer); };
  }, [base, items, code, pricing, changed, attempt]);
  const answer = changed ? current?.answer : base;
  const line = (original: ReorderLine) => {
    const key = repeatKey(original);
    const info = repeatInfo(original, cart, store);
    const suggested = base.request?.items?.find(i => repeatKey(i) === key)?.qty ?? (original.change === "missing" ? 0 : original.qty);
    const qty = selected[key] ?? suggested;
    const set = (n: number) => setSelected(was => ({ ...was, [key]: Math.max(0, Math.min(n, info.max)) }));
    const quoted = answer?.lines.find(l => repeatKey(l) === key);
    return { ...info, qty, suggested, set, quoted };
  };
  return {
    line, changed, answer, busy: changed && !!items.length && !current, pieces: items.reduce((n, i) => n + i.qty, 0),
    error: !items.length ? "اختر منتجاً واحداً على الأقل." : current?.error,
    reset: () => setSelected({}), retry: () => setAttempt(n => n + 1),
  };
}
