// A money page reads its own figures. What it missed while the phone was offline is asked for once, when the connection is back: the strip over
// the page has one retry, and the page behind it does not wait for a second.
import assert from "node:assert/strict";
import { test } from "node:test";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";

type Hook = { useBackOnline(readonly: boolean, missed: boolean, read: () => void): void };

test("what a page missed offline is read again when the connection is back, and nothing else is", () => {
  const p = phone({ stands: { "apps/captain/src/services/config.ts": { config: {}, isTestApp: false } } }), { useBackOnline } = p.use<Hook>("apps/captain/src/ui/MoneyKit");
  let reads = 0, put!: (now: { offline: boolean; missed: boolean }) => void;
  const Page = () => {
    const [now, set] = p.React.useState({ offline: false, missed: false });
    put = set as never;
    useBackOnline(now.offline, now.missed, () => { reads++; });
    return null;
  };
  p.show(p.React.createElement(Page));
  const turn = (offline: boolean, missed: boolean) => p.act(() => put({ offline, missed }));
  assert.equal(reads, 0, "a page reads for itself when it opens");
  turn(true, false); turn(true, true);
  assert.equal(reads, 0, "nothing is asked for offline");
  turn(false, true);
  assert.equal(reads, 1, "the connection is back");
  turn(false, false); turn(true, false); turn(false, false);
  assert.equal(reads, 1, "what arrived is not asked for again");
  p.leave();
});
