import assert from "node:assert/strict";
import test from "node:test";
import { createWebBack, type WebBackWindow } from "../src/live/web/history.ts";

// A browser tab's session history, as far as the app can touch it: entries, the current one, pushState/replaceState,
// back() as an asynchronous traversal that fires popstate, user activation and the input events that give it.
function fakeBrowser(start = "https://web.nature-care.net/", { activated = true, initialState = null as unknown, /** Nothing was open in this tab before it. */ first = false } = {}) {
  type Entry = { url: string; state: unknown };
  const before: Entry = { url: "https://elsewhere.example/", state: null };
  const entries: Entry[] = [before, { url: start, state: initialState }];
  let index = 1;
  let left = false;
  const listeners = new Map<string, Set<(event: any) => void>>();
  const activation = { hasBeenActive: activated };
  const fire = (type: string, event: any) => { for (const listener of [...(listeners.get(type) ?? [])]) listener(event); };
  const win: WebBackWindow = {
    get location() { return { href: entries[index].url } as Location; },
    history: {
      get state() { return entries[index].state; },
      get length() { return entries.length; },
      pushState(state: unknown, _title: string, url?: string | null) {
        entries.splice(index + 1);
        entries.push({ state, url: url ? new URL(url, entries[index].url).href : entries[index].url });
        index++;
      },
      replaceState(state: unknown, _title: string, url?: string | null) {
        entries[index] = { state, url: url ? new URL(url, entries[index].url).href : entries[index].url };
      },
      back() { setTimeout(() => go(-1), 0); },
    } as unknown as History,
    navigator: { userActivation: activation, userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/143" } as unknown as Navigator,
    addEventListener(type: string, listener: any) { (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(listener); },
    removeEventListener(type: string, listener: any) { listeners.get(type)?.delete(listener); },
  };
  function go(delta: number, extra: Record<string, unknown> = {}) {
    const next = index + delta;
    if (next < (first ? 1 : 0) || next >= entries.length) return;
    index = next;
    if (index === 0) { left = true; return; }
    fire("popstate", { state: entries[index].state, ...extra });
  }
  return {
    win,
    /** The browser's Back button, the Android back gesture or the iOS edge swipe (`visual`: the browser animated it). */
    back: (visual?: boolean) => go(-1, visual === undefined ? {} : { hasUAVisualTransition: visual }),
    forward: () => go(1),
    /** A popstate the page dispatches itself (new PopStateEvent("popstate")): no traversal, and no state on the event. */
    dispatched() { fire("popstate", { state: null }); },
    /** The page moves itself onto a new address of the same document (history.pushState), as a link opened inside it. */
    pushed(url: string) { win.history.pushState(win.history.state, "", url); },
    tap() { activation.hasBeenActive = true; fire("pointerup", {}); },
    get depth() { return entries.length - 1; },
    get index() { return index; },
    get url() { return entries[index].url; },
    get left() { return left; },
    entries,
  };
}
const settle = () => new Promise((done) => setTimeout(done, 5));

test("nothing open: no extra history entry, so Back leaves as it would from any page", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  const shell = back.register({ active: false, run: () => true });
  await settle();
  assert.equal(browser.depth, 1);
  shell.remove();
});

test("opening a layer adds one entry; Back closes the layer, stays in the app, and leaves no entry behind", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  let open = 0;
  const shell = back.register({ active: false, run: () => { open--; shell.setActive(open > 0); } });
  open = 1; shell.setActive(true);
  await settle();
  assert.equal(browser.depth, 2, "one guard entry while something can close");
  browser.back();
  await settle();
  assert.equal(open, 0);
  assert.equal(browser.left, false, "Back closed the layer instead of leaving");
  assert.equal(browser.depth, 2, "the forward entry stays until the next push replaces it");
  assert.equal(browser.index, 1);
  // A second Back now leaves the app (nothing is open).
  browser.back();
  assert.equal(browser.left, true);
});

test("each Back closes one layer, newest first, and the guard comes back while more is open", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  const closed: string[] = [];
  let depth = 2;
  const shell = back.register({ active: true, run: () => { closed.push("layer" + depth); depth--; shell.setActive(depth > 0); } });
  const sheet = back.register({ active: true, run: () => { closed.push("sheet"); sheet.remove(); } });
  await settle();
  browser.back(); await settle();
  browser.back(); await settle();
  browser.back(); await settle();
  assert.deepEqual(closed, ["sheet", "layer2", "layer1"]);
  assert.equal(browser.left, false);
  assert.equal(browser.index, 1);
  browser.back();
  assert.equal(browser.left, true);
});

test("a layer that refuses to close (busy, unsaved changes asked about) keeps Back inside the app", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  let asked = 0;
  back.register({ active: true, run: () => { asked++; } });
  await settle();
  browser.back(); await settle();
  browser.back(); await settle();
  assert.equal(asked, 2);
  assert.equal(browser.left, false);
  assert.equal(browser.depth, 2);
});

test("closing by the app's own button removes the guard, so the next Back leaves instead of doing nothing", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  let runs = 0;
  const layer = back.register({ active: true, run: () => { runs++; } });
  await settle();
  assert.equal(browser.index, 2);
  layer.setActive(false);
  await settle();
  assert.equal(browser.index, 1);
  assert.equal(runs, 0, "dropping the app's own entry runs no Back handler");
  browser.back();
  assert.equal(browser.left, true);
});

test("a listener re-registered on every render keeps its place under a sheet opened later", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  const order: string[] = [];
  let centre = back.register({ active: true, legacy: true, run: () => { order.push("centre"); return true; } });
  const sheet = back.register({ active: true, run: () => { order.push("sheet"); sheet.remove(); } });
  // React's effect without dependencies: cleanup and setup in the same commit.
  centre.remove();
  centre = back.register({ active: true, legacy: true, run: () => { order.push("centre"); return true; } });
  await settle();
  browser.back(); await settle();
  assert.deepEqual(order, ["sheet"]);
  centre.remove();
});

test("a legacy listener that answers false passes Back to the one below it", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  const order: string[] = [];
  back.register({ active: true, run: () => { order.push("shell"); } });
  back.register({ active: true, legacy: true, run: () => { order.push("inner"); return false; } });
  await settle();
  browser.back(); await settle();
  assert.deepEqual(order, ["inner", "shell"]);
});

test("no entry is added before she has touched the page: Chrome would skip it and Back would leave anyway", async () => {
  const browser = fakeBrowser("https://web.nature-care.net/?s=orders/order:x", { activated: false });
  const back = createWebBack(browser.win);
  back.register({ active: true, run: () => {} });
  await settle();
  assert.equal(browser.depth, 1);
  browser.tap();
  await settle();
  assert.equal(browser.depth, 2);
});

// Holds for Safari's Back and a script's history.back(); Chrome's own Back before a user gesture may skip the entry, which
// only a real Android phone can show (docs/marketer-web-back-device-checks.ar.md).
test("a sheet that opens by itself before any touch (the install invitation) gets its entry, so a history Back closes it", async () => {
  const browser = fakeBrowser("https://web.nature-care.net/", { activated: false });
  const back = createWebBack(browser.win);
  let open = true;
  const sheet = back.register({ active: true, beforeGesture: true, run: () => { open = false; sheet.setActive(false); } });
  await settle();
  assert.equal(browser.depth, 2, "its entry is added at once");
  browser.back();
  await settle();
  assert.equal(open, false, "Back closed the sheet");
  assert.equal(browser.left, false, "and stayed in the app");
  await settle();
  assert.equal(browser.depth, 2, "no entry is left above the page");
  assert.equal(browser.index, 1);
});

test("a reload on a guard entry keeps it, so the restored screen still closes with Back", async () => {
  const browser = fakeBrowser("https://web.nature-care.net/?s=orders/order:x", { activated: false, initialState: { nc: "guard" } });
  browser.entries.splice(1, 0, { url: "https://web.nature-care.net/?s=orders", state: { nc: "base" } });
  // [elsewhere, base, guard]: the fake started on the base; move it to the guard the reload landed on.
  browser.forward();
  const back = createWebBack(browser.win);
  let closed = 0;
  await settle();
  const shell = back.register({ active: true, run: () => { closed++; shell.setActive(false); } });
  await settle();
  assert.equal(browser.depth, 2, "no second guard on top of the restored one");
  browser.back(); await settle();
  assert.equal(closed, 1);
  assert.equal(browser.left, false);
});

test("the address follows the screen on whichever entry is current, and Back keeps it right", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  back.setUrl("/?s=orders");
  assert.equal(browser.url, "https://web.nature-care.net/?s=orders");
  const shell = back.register({ active: true, run: () => { shell.setActive(false); back.setUrl("/?s=orders"); } });
  await settle();
  back.setUrl("/?s=orders/order:x");
  assert.equal(browser.url, "https://web.nature-care.net/?s=orders/order:x");
  browser.back(); await settle();
  assert.equal(browser.url, "https://web.nature-care.net/?s=orders");
  // A sheet closed by Back changes no screen: the entry Back landed on still gets the current address.
  const sheet = back.register({ active: true, run: () => { sheet.remove(); } });
  await settle();
  back.setUrl("/?s=account");
  browser.back(); await settle();
  assert.equal(browser.url, "https://web.nature-care.net/?s=account");
});

test("Back reports whether the browser already animated it (iOS edge swipe), so the app does not animate twice", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  const seen: boolean[] = [];
  let open = true;
  const shell = back.register({ active: true, run: () => { seen.push(back.lastBack()?.visual ?? false); shell.setActive(open); } });
  await settle();
  browser.back(true); await settle();
  browser.back(false); await settle();
  open = false;
  browser.back(); await settle();
  assert.deepEqual(seen, [true, false, false]);
  assert.equal(back.lastBack(Date.now() + 10_000), null, "the report is only for the move it came with");
});

test("Forward onto the app's own entry is accepted without closing anything", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  let runs = 0;
  let open = true;
  const shell = back.register({ active: true, run: () => { runs++; open = false; shell.setActive(false); } });
  await settle();
  browser.back(); await settle();
  assert.equal(runs, 1);
  open = true; shell.setActive(true);
  browser.forward(); await settle();
  assert.equal(browser.depth, 2, "Forward reused the entry instead of stacking another");
  browser.back(); await settle();
  assert.equal(runs, 2);
  assert.equal(open, false);
});

test("a popstate the page dispatches itself is no Back: the entry it is on decides, not the event", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  let closed = 0;
  back.register({ active: true, run: () => { closed++; } });
  await settle();
  assert.equal(browser.depth, 2);
  browser.dispatched();
  await settle();
  assert.equal(closed, 0, "still on the app's own entry: nothing closes");
  assert.equal(browser.left, false);
  assert.equal(browser.depth, 2);
  browser.back(); await settle();
  assert.equal(closed, 1, "a real Back still closes");
});

test("the page's other popstate listeners read the address the browser landed on before the screen's is written", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  back.register({ active: true, run: () => {} });
  await settle();
  back.setUrl("https://web.nature-care.net/?s=account/programme");
  const read: string[] = [];
  browser.win.addEventListener("popstate", (() => read.push(browser.url)) as never);
  browser.pushed("/?club=goals&celebrate=4");
  browser.dispatched();
  await settle();
  assert.deepEqual(read, ["https://web.nature-care.net/?club=goals&celebrate=4"]);
  assert.equal(browser.url, "https://web.nature-care.net/?s=account/programme", "then the screen's own address is back");
});

test("Back with nowhere to go (a tab of its own, the installed app): still here, the next page he opens closes with Back again", async () => {
  const browser = fakeBrowser("https://web.nature-care.net/", { first: true });
  const back = createWebBack(browser.win);
  let page = "home";
  back.register({ active: true, run: () => { if (page === "home") return false; page = "home"; return true; } });
  await settle();
  browser.back(); await settle();
  assert.equal(browser.left, false, "nothing was before it");
  browser.tap(); page = "account";
  await settle();
  browser.back(); await settle();
  assert.equal(page, "home", "Back closes the page he opened after it");
});

test("a router that rewrites the entry leaves the guard known: after a reload Back is not one step longer", async () => {
  const browser = fakeBrowser();
  const back = createWebBack(browser.win);
  back.keepAlone();
  back.register({ active: true, run: () => {} });
  await settle();
  back.setUrl("/account");
  browser.win.history.replaceState({ id: "router" }, "", "/account");
  assert.deepEqual(browser.win.history.state, { id: "router", nc: "guard" });
  const again = createWebBack(browser.win);
  again.register({ active: true, run: () => {} });
  await settle();
  assert.equal(browser.depth, 2, "no second guard");
});
