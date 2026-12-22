// What waits for an animation's end (docs/entering-animations.ar.md, third table): the cart and the forms' sheet, which
// cover the page until they are taken away. Each runs here from its own source, closed whole and with its animation lost
// (no frame drawn, no end reported): it must be gone all the same, or an unseen window keeps every touch of the page.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { changing, clock, endsDone, nothing, seenAt, text, turn, wait, type Ending, type Kit, type Phone } from "../../../packages/naturecare-ui/testing/lostAnimation.ts";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";

const customer = "apps/customer/src/";
const cart = { cart: { lines: [] }, soldOut: [], changes: [] }, store = { products: [], offers: [], store: {} };
const sheet = (p: Phone, open: boolean) => p.React.createElement(p.use<Kit>(customer + "CartSheet").CartSheet as never, { open, close: nothing, store, cart, openProduct: nothing } as never);
const form = (p: Phone, open: boolean) => p.React.createElement(p.use<Kit>(customer + "form").Sheet as never, { open, close: nothing, title: "الدخول" } as never, text(p, "رقم الهاتف"));
const both = [["the cart closed (CartSheet)", "إغلاق السلة", sheet], ["a form's sheet closed (Sheet)", "رقم الهاتف", form]] as const;

endsDone(both.map(([name, reads, draw]): Ending => ({ name, gone: [reads], starts: (p) => changing(p, true, false, (open) => draw(p, open)), acts: turn })));

for (const [name, reads, draw] of both) {
  test(`${name} and opened again at once: the first closing never takes it away`, (t) => {
    clock(t);
    const p = phone();
    t.after(() => p.leave());
    let put!: (open: boolean) => void;
    const Page = () => { const [open, set] = p.React.useState(true); put = set; return draw(p, open); };
    p.show(p.React.createElement(Page));
    wait(p, 1500);
    p.act(() => put(false));
    p.pass(80, (step) => mock.timers.tick(step), true);
    p.act(() => put(true));
    wait(p, 1500);
    assert.equal(seenAt(p.seen(), reads), 1);
  });
}
