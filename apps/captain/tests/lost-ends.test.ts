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
const order = { id: "o", order_no: 12, customer_name: "زبون", fulfillment_type: "shipping", shipping_stage: "awaiting_handoff", shipping_company_id: "c", status: "assigned", items_total: 100, delivery_fee: 10, total: 110, collection_fee: 0, payment_method: "cash", items: [] };
const sale = { id: "s", order_no: 3, total: 100, created_at: "2026-12-22T10:00:00Z", order_items: [{ qty: 1, unit_price: 100, list_price: 90, products: { name: "زيت" } }] };
const rect = { x: 0, y: 0, width: 40, height: 40 };

endsDone([
  { name: "cash handed over: the receipt, with what he holds after it (WithdrawalsScreen)", reads: ["withdrawal-receipt", "عهدتك بعد"], ms: 6000,
    starts: (p, h) => { p.show(h(p.use<Kit>(ui + "Withdrawals").WithdrawalsScreen as never, { scope: "s", book: { custody: 500, open: rows, done: [] }, currency: "ل.س", prefs: { hold: 0, holdSeconds: 0, haptics: false }, readonly: false, busy: false, onStage: async () => {}, onCancel: async () => {}, onAssign: async () => {}, onDeliver: async () => posted, hideBalance: false } as never)); },
    acts: async (p) => {
      p.layout(48); p.press("withdrawal-deliver-7"); await answered(p);
      p.press("withdrawal-hold-7");
    } },
  { name: "a private order that left the cart for its place (PrivateSection)", reads: ["private-order-3", "private-deliver-3"], told: ["landed"],
    starts: (p, h, _, tell) => { changing(p, false, true, (on) => h(p.use<Kit>(ui + "PrivateSale").PrivateSection as never, { orders: on ? [sale] : [], currency: "ل.س", landing: on ? { id: "s", from: { x: 200, y: 600, width: 40, height: 40 } } : null, onLanded: () => tell("landed"), busy: false, onDeliver: nothing, onOpen: nothing } as never)); },
    acts: (p) => { turn(p); p.layout(120); } },
  { name: "a private order delivered: its card leaves (PrivateSection)", gone: ["private-order-3"],
    starts: (p, h) => { changing(p, [sale], [], (orders) => h(p.use<Kit>(ui + "PrivateSale").PrivateSection as never, { orders, currency: "ل.س", landing: null, onLanded: nothing, busy: false, onDeliver: nothing, onOpen: nothing } as never)) },
    acts: turn },
  { name: "what happened to the parcel chosen: its own page after the window of choices has left (ShippingSheet)", reads: ["shipping-handover", "shipping-waybill"], gone: ["ماذا حدث مع الزبون؟"],
    starts: (p, h) => p.show(h(p.use<Kit>(ui + "ShippingSheet").ShippingSheet as never, { order, orders: [order], currency: "ل.س", hidden: false, readonly: false, country: "963", template: "", images: {}, start: "events",
      context: { due: {}, reminded: new Set(), matches: new Set(), areas: [], provinces: [] }, companies: { c: { id: "c", name: "شركة" } }, onRun: async () => {}, onCheck: async () => null, onClose: nothing, onReassign: nothing, onReceiptUpdated: nothing, onRemind: nothing,
      onDetails: nothing, onAccounts: nothing, onOpen: nothing, onSay: nothing } as never)),
    acts: (p) => p.press("shipping-op-handoff") },
  { name: "a sheet closed (Sheet)", gone: ["نص النافذة"],
    starts: (p, h) => { const Page = () => { const [open, setOpen] = p.React.useState(true); return open ? h(p.use<Kit>(ui + "primitives").Sheet as never, { title: "نافذة", onClose: () => setOpen(false) } as never, text(p, "نص النافذة")) : null; }; p.show(h(Page)); },
    acts: (p) => p.press("إغلاق النافذة") },
  { name: "the new look, spreading from the finger (CircularReveal)", told: ["covered", "done"],
    starts: (p, h, _, tell) => { const at = { x: 10, y: 10, color: "#000" }; changing(p, false, true, (on) => h(p.use<Kit>(ui + "ThemeStudio").CircularReveal as never, { at: on ? at : null, onCovered: () => tell("covered"), onDone: () => tell("done") } as never)) },
    acts: turn },
  { name: "a product that flew to the sale's cart (Flight)", told: ["landed"],
    starts: (p, h, _, tell) => { const Cart = () => { const [flying, setFlying] = p.React.useState(false); later.set(p, () => p.act(() => setFlying(true))); return flying ? h(p.use<Kit>(ui + "PrivateSale").Flight as never, { from: rect, to: rect, label: "زيت", onEnd: () => { tell("landed"); setFlying(false); } } as never) : null; }; p.show(h(Cart)); },
    acts: (p) => later.get(p)!() },
  { name: "cash that entered his custody: the passing «+» leaves (CustodyFab)", gone: ["custody-gain"],
    starts: (p, h) => { const gain = { id: 1, amount: 50 }; changing(p, false, true, (on) => h(p.use<Kit>(ui + "Odometer").CustodyFab as never, { value: 100, currency: "ل.س", hidden: false, drop: null, gain: on ? gain : null, onPress: nothing } as never)) },
    acts: turn },
  { name: "a group folded away (Collapsible)", gone: ["تفاصيل المجموعة"],
    starts: (p, h) => { changing(p, true, false, (open) => h(p.use<Kit>(ui + "ShippingSwitcher").Collapsible as never, { open } as never, text(p, "تفاصيل المجموعة"))) },
    acts: turn },
] satisfies Ending[], stands);
