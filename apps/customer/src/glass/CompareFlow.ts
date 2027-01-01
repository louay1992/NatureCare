import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useToast } from "@naturecare/ui/src/Toast";
import type { AreaApi } from "../area";
import { lineKey } from "../cart";
import { catalogOf } from "../catalog";
import { money } from "../format";
import { useLayer } from "../history";
import type { MarksApi } from "../marks";
import type { OpenStore } from "../model";
import { usePetal } from "../Petal";
import type { CartApi } from "../useCart";
import { alternatives, bill, budgetAmount, choices, idOf, preview, propose, recheck, resolve, withDelivery, withinBudget,
  type Candidate, type Context, type Picked, type Proposal } from "./ComparePricing";

export type CompareProps = {
  store: OpenStore; cart: CartApi; area: AreaApi; openCart: () => void; openArea?: () => void; pending?: boolean; retryStock?: () => void;
  openProduct: (id: string, option?: string) => void; marks: MarksApi;
  door?: number; offline?: boolean; openCategory?: (id:string) => void; notify?: (id:string,option?:string) => void;
};
type Request = { code: string; view: "compare" | "budget" | "alternatives"; id?: string; option?: string | null; key: number };
const pairs = new Map<string, Picked[]>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
let serial = 0;
let active: Request | null = null;
function reveal(next: Request | null) {
  active = next;
  listeners.forEach(fn => fn());
}
export function openCompare(code: string, id?: string, option?: string | null) {
  reveal({ code, view: "compare", id, option, key: ++serial });
}
export function openBudget(code: string) {
  reveal({ code, view: "budget", key: ++serial });
}
export function openAlternatives(code: string, id: string, option?: string | null) {
  reveal({ code, view: "alternatives", id, option, key: ++serial });
}
export const useCompareRequest = (code: string) =>
  useSyncExternalStore(subscribe, () => active?.code === code ? active : null, () => null);
export const useCompareVisible = (code: string) => !!useCompareRequest(code);

/** Each card observes just its SKU. A generic tile represents all of that product's choices. */
export function useCompared(code:string, id:string, option?:string) {
  return useSyncExternalStore(subscribe, () => pairs.get(code)?.some(
    item => item.product_id === id && (!option || item.option_id === option),
  ) ?? false, () => false);
}

function requested(store: OpenStore, req: Request) {
  if (!req.id) return null;
  const p = catalogOf(store.products).byId.get(req.id)?.product;
  const option = req.option ?? p?.options.find(o => o.available)?.id ?? p?.options[0]?.id ?? null;
  return resolve(store,{ product_id:req.id, option_id:option });
}

function initialPair(store: OpenStore, req: Request) {
  const ids = (pairs.get(req.code) ?? []).filter(pick => resolve(store,pick));
  const extra = req.view === "compare" ? requested(store,req) : null;
  if (extra && !ids.some(pick => lineKey(pick) === extra.key) && ids.length < 2) ids.push(idOf(extra));
  return ids;
}

export function useComparison(props: CompareProps, req: Request) {
  const { store, cart:api, area, openCart, openProduct, openArea, offline } = props;
  const { cart, dispatch } = api;
  const code = req.code;
  const [picked, pick] = useState(() => initialPair(store,req));
  const [handled, setHandled] = useState(false);
  const [qty, changeQty] = useState(1);
  const [slot, setSlot] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [limit, more] = useState(16);
  const [budget, enter] = useState("");
  const [held, lock] = useState<string[]>([]);
  const [reviewing, review] = useState<Proposal | null>(null);
  const [shown, show] = useState(3);
  const [error, warn] = useState("");
  const [revision, refresh] = useState(0);
  const { fly } = usePetal();
  const toast = useToast();
  const context = useMemo<Context>(() => ({
    store, cart, revision, area:area.chosen?.area ?? null,
    fee:area.now?.served && !area.failed ? area.now.fee : null,
    shipping:area.now?.fulfillment === "shipping", door:props.door ?? 0,
  }), [area,cart,store,props.door,revision]);
  const seller = preview(context);
  const ready = api.loaded && !offline && !props.pending && !props.retryStock && (seller || withDelivery(context));
  const origin = useMemo(() => bill(context),[context]);
  const focus = requested(store,req);
  const pair = picked.map(pick => resolve(store,pick)).filter((item): item is Candidate => !!item);
  const outside = !handled && req.view === "compare" && focus && !pair.some(c => c.key === focus.key) ? focus : null;
  const cartLine = (item: Candidate) => cart.lines.find(l => lineKey(l) === item.key);
  const rows = pair.map(item => ({ item, current:cartLine(item), plan:ready ? propose(context,item,qty,undefined,origin) : null }));
  const inCart = rows.find(r => r.current)?.current;
  const target = rows.find(r => !r.current);
  const decision = inCart && target && ready ? {
    source:inCart, item:target.item, both:target.plan, swap:propose(context,target.item,qty,inCart,origin),
  } : null;
  const peer = slot === null ? undefined : pair[slot === 0 ? 1 : 0];
  const options = slot === null ? [] : choices(store,cart,query,peer);
  const ceiling = budgetAmount(budget);
  const offers = useMemo(() => {
    if (!ready) return [];
    const source = requested(context.store,req);
    if (req.view === "alternatives" && source) {
      const unavailable = context.cart.lines.find(l => lineKey(l) === source.key && l.qty > source.limit);
      return alternatives(context,source,unavailable);
    }
    if (req.view === "budget" && ceiling) return withinBudget(context,ceiling,held);
    return [];
  },[ready,context,req,ceiling,held]);
  const close = () => { if (active === req) reveal(null); };
  const back = () => { if (slot != null) setSlot(null); else if (reviewing) review(null); else close(); };
  useLayer(!seller, close);
  useLayer(!seller && slot != null, () => setSlot(null));
  useEffect(() => {
    pairs.set(code,picked);
    listeners.forEach(fn => fn());
  },[code,picked]);
  const cleanup = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(cleanup.current);
    return () => {
      cleanup.current = setTimeout(() => { if (active === req) reveal(null); }, 0);
    };
  }, [req]);

  // A different cart or store supersedes any outstanding review. No mutation on stale data or repeated taps.
  const applied = useRef<Proposal | null>(null);
  const [undo, setUndo] = useState<{ plan: Proposal; context: Context } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const timeout = setTimeout(() => setUndo(null), 6500);
    return () => clearTimeout(timeout);
  }, [undo]);
  const reversible = undo && undo.plan.next === cart && undo.context.store === store
    && undo.context.area === context.area && undo.context.fee === context.fee && undo.context.door === context.door;
  function revert() {
    if (!reversible || !undo || !ready) return;
    dispatch({type:"replace",expected:undo.plan.next,cart:{ ...undo.plan.before,updated_at:Date.now() }});
    applied.current = null; setUndo(null);
  }
  function apply(intent: Proposal, from?: unknown) {
    if (!ready || active !== req || applied.current?.before === cart) return;
    const plan = recheck(context,intent);
    if (!plan || (req.view === "budget" && (!plan.from || held.includes(lineKey(plan.from))
        || !ceiling || plan.quote.total > ceiling || reviewing !== intent))) {
      review(null); warn("تغيّرت السلّة أو الكمية المتاحة. راجع الإجمالي من جديد."); refresh(n => n + 1);
      return;
    }
    applied.current = plan; setUndo({plan,context});
    if (from && req.view === "compare" && !plan.from) {
      const target = plan.next.lines.find(l => lineKey(l) === plan.target.key);
      if (target) fly(from,undefined,{key:plan.target.key,qty:target.qty,image:plan.target.image});
    }
    dispatch({ type:"replace", expected:plan.before, cart:plan.next });
    review(null); warn("");
    if (req.view !== "compare") {
      const title = req.view === "budget" ? "وفّرت " + money(plan.gain) : plan.from ? "تمّ الاستبدال" : "أُضيف إلى السلّة";
      toast.show({key:"glass-cart",title, message:"الإجمالي " + money(plan.quote.total), meaning:"info", durationMs:6500,
        action:{label:"تراجع",onPress:() => dispatch({type:"replace",expected:plan.next,cart:{ ...plan.before,updated_at:Date.now() }})}});
      close(); openCart();
    }
  }
  function choose(index: number, item: Candidate) {
    if (pair.some((other,i) => i !== index && item.key === other.key)) {
      warn("هذا الخيار في المقارنة بالفعل"); return;
    }
    const next = pair.map(idOf);
    next[Math.min(index,next.length)] = idOf(item);
    setHandled(true); pick(next); changeQty(1); setSlot(null); warn("");
  }
  const destination = seller ? "قبل التوصيل" : area.chosen?.name || "اختر المنطقة";
  const message = seller ? "معاينة المتجر · الإجمالي قبل التوصيل."
    : offline ? "أعد الاتصال لتحديث السعر والتوفّر."
    : props.retryStock ? "تعذّر التحقق من مخزون المنطقة."
    : !area.chosen ? "اختر منطقة التوصيل لحساب الإجمالي والتحقق من التوفّر."
    : area.failed ? "تعذّر التحقق من أجرة التوصيل. أعد المحاولة."
    : area.gone || area.now?.served === false ? "هذه المنطقة غير مخدّمة. اختر عنواناً آخر."
    : !ready ? "ننتظر تأكيد التوفّر وأجرة التوصيل…"
    : origin.pending ? "يتطلّب احتساب العرض مراجعة السلّة قبل تأكيد الطلب." : "";
  const title = slot !== null ? "اختر للمقارنة" : req.view === "budget" ? "بدّل ضمن ميزانيتي"
    : req.view === "alternatives" ? "البدائل والتوفّر" : "قارن في سلّتي";
  return {
    props, req, title, context, ready, seller, origin, focus, pair, rows, qty, options, slot, query, limit, offers, shown,
    reviewing, ceiling, budget, held, decision, outside, message, destination, error, reversible, undo, choose, revert, apply,
    back, close, changeQty, review, more, show,
    setQuery:(value: string) => { setQuery(value); more(16); },
    setBudget:(value: string) => { enter(value); review(null); show(3); },
    toggleHold:(key: string) => { lock(held.includes(key) ? held.filter(k => k !== key) : [...held,key]); review(null); show(3); },
    remove:(index: number) => { setHandled(true); pick(pair.filter((_,i) => i !== index).map(idOf)); changeQty(1); warn(""); },
    picker:(index: number) => { setSlot(index); setQuery(""); more(16); },
    location:area.failed ? area.retry : openArea,
    cart:() => { close(); openCart(); },
    detail:(item: Candidate) => { close(); openProduct(item.product_id,item.option_id ?? undefined); },
  };
}
export type Comparison = ReturnType<typeof useComparison>;
