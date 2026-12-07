import test from "node:test";
import assert from "node:assert/strict";
import { activateUpdate, updateAddress } from "../src/live/web/update.ts";

// «تحديث الآن» on the marketer web: the new service worker is often still installing (precaching the new build) when the
// page offers the update. The tap waits for it to finish, hands over to it, and only then reloads, so the reload is
// answered by the new build and not by the kept page of the build she is leaving.

type Listener = () => void;
class FakeContainer {
  private listeners: Listener[] = [];
  changes = 0;
  addEventListener(type: string, fn: Listener) { if (type === "controllerchange") this.listeners.push(fn); }
  removeEventListener(_type: string, fn: Listener) { this.listeners = this.listeners.filter((l) => l !== fn); }
  takeOver() { this.changes += 1; this.listeners.forEach((l) => l()); }
}
class FakeWorker {
  state: string;
  posted: unknown[] = [];
  private listeners: Listener[] = [];
  private container?: FakeContainer;
  constructor(state: string, container?: FakeContainer) { this.state = state; this.container = container; }
  addEventListener(type: string, fn: Listener) { if (type === "statechange") this.listeners.push(fn); }
  removeEventListener(_type: string, fn: Listener) { this.listeners = this.listeners.filter((l) => l !== fn); }
  postMessage(message: unknown) {
    this.posted.push(message);
    // The worker skips waiting: it activates and takes the page over.
    if ((message as { type?: string }).type === "naturecare:activate-update") setTimeout(() => this.container?.takeOver(), 5);
  }
  become(state: string) { this.state = state; this.listeners.forEach((l) => l()); }
}
type FakeRegistration = { installing: FakeWorker | null; waiting: FakeWorker | null; updates: number; update: () => Promise<void> };
const registration = (parts: { installing?: FakeWorker | null; waiting?: FakeWorker | null }) => {
  const r: FakeRegistration = { installing: parts.installing ?? null, waiting: parts.waiting ?? null, updates: 0, update: async () => { r.updates += 1; } };
  return r;
};

test("a worker still installing is awaited, then asked to take over, and the page reloads only after it has", async () => {
  const container = new FakeContainer();
  const fresh = new FakeWorker("installing", container);
  const reg = registration({ installing: fresh });
  setTimeout(() => { reg.installing = null; reg.waiting = fresh; fresh.become("installed"); }, 20);
  const outcome = await activateUpdate(reg as never, container as never, { installWait: 2000, activateWait: 2000 });
  assert.equal(outcome, "activated");
  assert.deepEqual(fresh.posted, [{ type: "naturecare:activate-update" }]);
  assert.equal(container.changes, 1);
});

test("a worker already waiting takes over at once", async () => {
  const container = new FakeContainer();
  const fresh = new FakeWorker("installed", container);
  const outcome = await activateUpdate(registration({ waiting: fresh }) as never, container as never, { installWait: 2000, activateWait: 2000 });
  assert.equal(outcome, "activated");
  assert.equal(fresh.posted.length, 1);
});

test("no worker (blocked, private window, failed install): the page still reloads, past the kept page", async () => {
  const container = new FakeContainer();
  assert.equal(await activateUpdate(null, container as never, { installWait: 50, activateWait: 50 }), "none");
  assert.equal(await activateUpdate(registration({}) as never, container as never, { installWait: 50, activateWait: 50 }), "none");
  // An install that fails leaves no waiting worker.
  const broken = new FakeWorker("installing", container);
  const reg = registration({ installing: broken });
  setTimeout(() => { reg.installing = null; broken.become("redundant"); }, 10);
  assert.equal(await activateUpdate(reg as never, container as never, { installWait: 2000, activateWait: 50 }), "none");
});

test("an install that never ends is not waited for forever", async () => {
  const container = new FakeContainer();
  const stuck = new FakeWorker("installing", container);
  const started = Date.now();
  assert.equal(await activateUpdate(registration({ installing: stuck }) as never, container as never, { installWait: 60, activateWait: 60 }), "timeout");
  assert.ok(Date.now() - started < 1000);
});

test("the reload address carries the update mark and keeps the screen's own address", () => {
  assert.equal(updateAddress({ pathname: "/orders", search: "?club=abc", hash: "#top" }, 17), "/orders?club=abc&nc-update=17#top");
  assert.equal(updateAddress({ pathname: "/", search: "", hash: "" }, 5), "/?nc-update=5");
  // An earlier mark is replaced, never doubled.
  assert.equal(updateAddress({ pathname: "/", search: "?nc-update=1", hash: "" }, 9), "/?nc-update=9");
});
