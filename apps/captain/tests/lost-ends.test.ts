// What waits for an animation's end (docs/entering-animations.ar.md, third table): the receipt after cash is handed
// over, the next step of a sheet, a window that closes, a card that leaves. Each runs here from its own source, whole
// and with its animation lost (no frame drawn, no end reported): what comes after it must come all the same.
import { answered, endsDone, changing, nothing, text, turn, type Ending, type Kit, type Phone } from "../../../packages/naturecare-ui/testing/lostAnimation.ts";

const ui = "apps/captain/src/ui/";
const withdrawal = { id: "w1", revision: 1, request_no: 7, name: "سلمى", area: "المزة", amount: 100, fee: 5, net: 95, requested_at: "2026-12-22T10:00:00Z", state: "new", stage: null };
const rows = [withdrawal, { ...withdrawal, id: "w2", request_no: 8, name: "هناء" }];
const posted = { request_no: 7, name: "سلمى", net: 95, fee: 5, custody_before: 500, custody_after: 400, delivered_at: "2026-12-22T10:00:00Z", amount: 100 };
const stands = {
  "apps/captain/src/services/config.ts": { config: {}, isTestApp: false }, "apps/captain/src/services/branding.tsx": { useBranding: () => ({}) },
  "apps/captain/src/services/api.ts": { api: { pickups: async () => ({ custody: 500, currency: "ل.س", counts: { new: 2 }, total: 2, rows }), pickupReceipt: async () => null, shippingCompanies: async () => [], shippingReceiptList: async () => [] } },
  "apps/captain/src/services/pickupAttempts.ts": { outstandingPickups: async () => [], rememberPickup: async () => {} },
};
const later = new WeakMap<Phone, () => void>();
const order = { id: "o", order_no: 12, customer_name: "زبون", fulfillment_type: "shipping", shipping_stage: "awaiting_handoff", status: "assigned", items_total: 100, delivery_fee: 10, total: 110, collection_fee: 0, payment_method: "cash", items: [] };
const sale = { id: "s", order_no: 3, total: 100, created_at: "2026-12-22T10:00:00Z", order_items: [{ qty: 1, unit_price: 100, list_price: 90, products: { name: "زيت" } }] };
const rect = { x: 0, y: 0, width: 40, height: 40 };

endsDone([
  { name: "cash handed over: the receipt, with what he holds after it (WithdrawalsScreen)", reads: ["withdrawal-receipt", "withdrawal-custody"], ms: 6000,
    starts: (p, h) => { p.show(h(p.use<Kit>(ui + "Withdrawals").WithdrawalsScreen as never, { scope: "s", book: { custody: 500, open: rows, done: [] }, currency: "ل.س", prefs: { hold: 0, holdSeconds: 0, haptics: false }, readonly: false, busy: false, onStage: async () => {}, onCancel: async () => {}, onAssign: async () => {}, onDeliver: async () => posted, hideBalance: false } as never)); },
    acts: async (p) => {
      p.layout(48); p.press("withdrawal-7"); await answered(p);
      p.press("withdrawal-hold-7");
    } },
  { name: "a private order that left the cart for its place (PrivateSection)", reads: ["private-order-3", "private-deliver-3"], told: ["landed"],
    starts: (p, h, _, tell) => { changing(p, false, true, (on) => h(p.use<Kit>(ui + "PrivateSale").PrivateSection as never, { orders: on ? [sale] : [], currency: "ل.س", landing: on ? { id: "s", from: { x: 200, y: 600, width: 40, height: 40 } } : null, onLanded: () => tell("landed"), busy: false, onDeliver: nothing, onOpen: nothing } as never)); },
    acts: (p) => { turn(p); p.layout(120); } },
  { name: "a private order delivered: its card leaves (PrivateSection)", gone: ["private-order-3"],
    starts: (p, h) => { changing(p, [sale], [], (orders) => h(p.use<Kit>(ui + "PrivateSale").PrivateSection as never, { orders, currency: "ل.س", landing: null, onLanded: nothing, busy: false, onDeliver: nothing, onOpen: nothing } as never)) },
    acts: turn },
  { name: "a move of the shipment chosen: its form (ShippingSheet)", reads: ["shipping-mini-header"],
    starts: (p, h) => p.show(h(p.use<Kit>(ui + "ShippingSheet").ShippingSheet as never, { order, currency: "ل.س", readonly: false, onRun: async () => {}, onClose: nothing, company: { id: "c", name: "شركة" } } as never)),
    acts: (p) => p.press(p.seen().find((one) => one.kind === "press" && /^shipping-(op|main|next)/.test(one.text))!.text) },
  { name: "a sheet closed (Sheet)", gone: ["نص النافذة"],
    starts: (p, h) => { const Page = () => { const [open, setOpen] = p.React.useState(true); return open ? h(p.use<Kit>(ui + "primitives").Sheet as never, { title: "نافذة", onClose: () => setOpen(false) } as never, text(p, "نص النافذة")) : null; }; p.show(h(Page)); },
    acts: (p) => p.press("إغلاق النافذة") },
  { name: "the new look, spreading from the finger (CircularReveal)", told: ["covered", "done"],
    starts: (p, h, _, tell) => { const at = { x: 10, y: 10, color: "#000" }; changing(p, false, true, (on) => h(p.use<Kit>(ui + "ThemeStudio").CircularReveal as never, { at: on ? at : null, onCovered: () => tell("covered"), onDone: () => tell("done") } as never)) },
    acts: turn },
  { name: "a product that flew to the sale's cart (Flight)", told: ["landed"],
    starts: (p, h, _, tell) => { const Cart = () => { const [flying, setFlying] = p.React.useState(false); later.set(p, () => p.act(() => setFlying(true))); return flying ? h(p.use<Kit>(ui + "PrivateSale").Flight as never, { from: rect, to: rect, label: "زيت", onEnd: () => { tell("landed"); setFlying(false); } } as never) : null; }; p.show(h(Cart)); },
    acts: (p) => later.get(p)!() },
  { name: "a new tier told over the page, once he answers it (IncentiveCelebrationNote)", told: ["hidden"],
    starts: (p, h, _, tell) => { const celebration = { cycle_id: "c", tier: { key: "gold", name: "الذهبية", rank: 3, min: 0.9, min_percent: 90, per_order: 1500, bonus: 0 }, first: false, ratio_display: 90, delivered: 54, denominator: 60, per_order: 1500, bonus: 0, previous_per_order: 1000, expected: 81000, currency: "ل.س", ends_at: "2027-01-15T10:00:00Z" };
      changing(p, true, false, (on) => h(p.use<Kit>(ui + "IncentiveCelebration").IncentiveCelebrationNote as never, { celebration, hiddenAmounts: false, visible: on, calm: true, inset: 90, onShown: nothing, onHidden: () => tell("hidden"), onClose: nothing, onOpen: nothing } as never)); },
    acts: turn },
  { name: "a group folded away (Collapsible)", gone: ["تفاصيل المجموعة"],
    starts: (p, h) => { changing(p, true, false, (open) => h(p.use<Kit>(ui + "ShippingSwitcher").Collapsible as never, { open } as never, text(p, "تفاصيل المجموعة"))) },
    acts: turn },
] satisfies Ending[], stands);
