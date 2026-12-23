// «أعد الطلب» as the screens read it: one of her orders priced again today (customer_reorder_preview), again when she
// names another area; and what the comparison hands on, kept on the device under her orders' own prefix (signing out
// forgets it, storage.forgetCarts): the confirmation's lines and quote, or the lines «تعديل السلة» puts in her cart.
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountError, reorderPreview, sessionUser } from "./account";
import type { ServerItem } from "./checkout";
import { signedOutError } from "./orders";
import type { ReorderAnswer, ReorderDraft } from "./reorder";
import { load, save } from "./storage";

const SLOW_MS = 6000;
const DRAFT = "naturecare.customer.orders.reorder.";
const CART = "naturecare.customer.orders.reorder-cart.";

export type ReorderState =
  | { phase: "loading"; slow: boolean }
  | { phase: "signedOut" }
  | { phase: "failed"; kind: "offline" | "server"; message: string }
  /** `pricing`: a new area (or a retry) is being priced; what is shown stays (dimmed) until the answer lands. */
  | { phase: "ready"; answer: ReorderAnswer; pricing: boolean; error: string | null };

type Inner = Exclude<ReorderState, { phase: "ready" }> | { phase: "ready"; answer: ReorderAnswer; for: string; retrying: boolean; error: string | null };

/** Her order at today's prices. `session` changes when she signs in, to read again; `area` (from the address) asks for
 *  another area than the order's. */
export function useReorder(id: string, session: number, area: string | null) {
  const key = area ?? "";
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Inner>({ phase: "loading", slow: false });
  const shown = useRef<ReorderAnswer | null>(null);
  useEffect(() => {
    let alive = true;
    const slow = setTimeout(() => { if (alive) setState((s) => (s.phase === "loading" ? { phase: "loading", slow: true } : s)); }, SLOW_MS);
    void (async () => {
      try {
        if (!(await sessionUser())) { if (alive) setState({ phase: "signedOut" }); return; }
        const answer = await reorderPreview(id, key || null);
        if (!alive) return;
        shown.current = answer;
        setState({ phase: "ready", answer, for: key, retrying: false, error: null });
      } catch (error) {
        if (!alive) return;
        if (error instanceof AccountError && signedOutError(error.code)) { setState({ phase: "signedOut" }); return; }
        const offline = error instanceof AccountError && error.code === "offline";
        const message = offline ? error.message : error instanceof AccountError && error.code === "AREA" ? error.message
          : "تعذّر تسعير الطلب الآن. أعد المحاولة بعد قليل.";
        // A new area that could not be priced leaves the last comparison in place, with the reason beside it.
        if (shown.current) setState({ phase: "ready", answer: shown.current, for: key, retrying: false, error: message });
        else setState({ phase: "failed", kind: offline ? "offline" : "server", message });
      } finally { clearTimeout(slow); }
    })();
    return () => { alive = false; clearTimeout(slow); };
  }, [id, session, key, attempt]);
  const retry = useCallback(() => {
    setState((s) => (s.phase === "ready" ? { ...s, retrying: true, error: null } : { phase: "loading", slow: false }));
    setAttempt((n) => n + 1);
  }, []);
  // A new area is priced from the moment the address names it: what she reads stays, dimmed, until its answer.
  const view: ReorderState = state.phase === "ready"
    ? { phase: "ready", answer: state.answer, pricing: state.for !== key || state.retrying, error: state.for === key ? state.error : null }
    : state;
  return { state: view, retry };
}

const PLACED = "naturecare.customer.orders.reorder-placed.";
export type Placed = { id: string; order_no: number | string };
const placedNow = new Set<(order: string, placed: Placed) => void>();
/** The order a reorder already gave, so its comparison says so before a second one: at once where it is on screen (she
 *  went back while it was being sent), and whenever it opens. */
export async function keepPlaced(order: string, placed: Placed) {
  placedNow.forEach((tell) => tell(order, placed));
  await save(PLACED + order, JSON.stringify(placed));
}
export async function readPlaced(order: string): Promise<Placed | null> {
  const text = await load(PLACED + order);
  try { return text ? (JSON.parse(text) as Placed) : null; } catch { return null; }
}
export function usePlaced(order: string) {
  const [placed, setPlaced] = useState<{ order: string; value: Placed | null } | null>(null);
  useEffect(() => {
    let alive = true, told = false;
    const tell = (of: string, value: Placed) => { if (of === order) { told = true; setPlaced({ order, value }); } };
    placedNow.add(tell);
    void readPlaced(order).then((value) => { if (alive && !told) setPlaced({ order, value }); });
    return () => { alive = false; placedNow.delete(tell); };
  }, [order]);
  return placed && placed.order === order ? placed.value : null;
}

const kept = new Map<string, ReorderDraft>();
/** Signing out: the lines, recipient and address of her orders leave the memory too. */
export const forgetDrafts = () => kept.clear();

/** The confirmation of a reorder: its lines, place and quote, for the checkout it opens (a reload of it finds them too). */
export async function keepDraft(draft: ReorderDraft) {
  kept.set(draft.order, draft);
  await save(DRAFT + draft.order, JSON.stringify(draft));
}
export async function readDraft(order: string): Promise<ReorderDraft | null> {
  const here = kept.get(order);
  if (here) return here;
  const text = await load(DRAFT + order);
  try { return text ? (JSON.parse(text) as ReorderDraft) : null; } catch { return null; }
}
export async function forgetDraft(order: string) {
  kept.delete(order);
  await save(DRAFT + order, "");
}

/** «تعديل السلة»: today's lines, waiting for her store to open and take them into her cart. */
export async function keepCartLines(code: string, items: ServerItem[]) {
  await save(CART + code, JSON.stringify(items));
}
export async function takeCartLines(code: string): Promise<ServerItem[] | null> {
  const text = await load(CART + code);
  if (!text) return null;
  await save(CART + code, "");
  try { const items = JSON.parse(text) as ServerItem[]; return Array.isArray(items) && items.length ? items : null; } catch { return null; }
}

/** The confirmation's draft for a checkout opened from a link or a reload: read once for each person (`person`,
 *  useAccount), `null` when there is none. */
export function useDraft(order: string | undefined, person: number) {
  const [draft, setDraft] = useState<{ order: string; person: number; value: ReorderDraft | null } | null>(null);
  useEffect(() => {
    if (!order) return;
    let alive = true;
    void readDraft(order).then((value) => { if (alive) setDraft({ order, person, value }); });
    return () => { alive = false; };
  }, [order, person]);
  return !order ? { ready: true, draft: null } : draft && draft.order === order && draft.person === person ? { ready: true, draft: draft.value } : { ready: false, draft: null };
}
