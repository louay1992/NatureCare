import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { redirectSystemPath } from "../src/app/+native-intent.ts";
import { orderLink } from "../src/domain/orderNotice.ts";

const origin = "https://naturecare-operations.netlify.app";
const id = "00112233-4455-4677-8899-aabbccddeeff";
const q = "?order=" + id + "&notification=1";

test("legacy and canonical order taps open through the authenticated listener only", () => {
  for (const prefix of ["", origin, "https://applications.nature-care.net", "naturecare-captain://", "naturecare-captain:/"]) {
    for (const route of ["/captain.html", "/captain"]) {
      const path = prefix + route + q;
      assert.equal(redirectSystemPath({ path, initial: true }), "/", path);
      assert.equal(redirectSystemPath({ path, initial: false }), null, path);
      assert.equal(orderLink(path, origin), id, path);
    }
  }
  assert.equal(orderLink("naturecare-captain://captain.html" + q, origin), id);
  assert.equal(orderLink("naturecare-captain://other" + q, origin), null);
  assert.equal(orderLink("naturecare-captain://other/captain" + q, origin), null);
  assert.equal(orderLink("naturecare-captain-preview:///captain.html" + q, origin, true), id);
  assert.equal(orderLink(origin + "/captain.html?notification=1&order=" + id.toUpperCase(), origin), id);
});

test("wrong app, untrusted origin, ambiguous and malformed order URLs never select an order", () => {
  for (const path of ["/captain.html", "/captain.html?notification=1", "/captain.html?order=" + "-".repeat(36),
    "/captain.html" + q + "&order=" + id, "/captain" + q + "&exchange=" + id, "/captain" + q + "&event=" + id,
    "/marketer.html" + q, "naturecare-marketer:///captain.html" + q, "https://example.test/captain.html" + q,
    "naturecare-captain-preview:///captain.html" + q, "not a link"]) assert.equal(orderLink(path, origin), null, path);
  for (const path of ["/orders", "/settings", "/stock", "/marketer.html" + q, "/captain?order=" + id])
    assert.equal(redirectSystemPath({ path, initial: false }), path);
  for (const path of ["/captain.html", "/captain.html?notification=1", "/captain.html?order=bad"]) {
    assert.equal(redirectSystemPath({ path, initial: true }), "/");
    assert.equal(redirectSystemPath({ path, initial: false }), null);
  }
});

test("a notice touched after the phone closed the app keeps its link until React starts", () => {
  const load = createRequire(import.meta.url);
  const { instrument } = load("../plugins/with-latest-link.js");
  const source = "class MainActivity : ReactActivity() {\n  override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(null) }\n}\n";
  const code = instrument(source);
  assert.match(code, /override fun onNewIntent\(intent: android\.content\.Intent\) \{\s+setIntent\(intent\)\s+super\.onNewIntent\(intent\)\s+\}/);
  assert.equal(instrument(code), code);
  // Beside the other change of the same window, in either order.
  const privacy = load("../plugins/with-private-recents.js").instrument;
  for (const both of [privacy(code), instrument(privacy(source))]) {
    assert.match(both, /setIntent\(intent\)/);
    assert.match(both, /captainRecentsShield = false/);
  }
  // A window that Expo writes differently one day is looked at before it is changed.
  assert.throws(() => instrument("class MainActivity : OtherActivity() {}"));
  assert.throws(() => instrument(source.replace("{\n", "{\n  override fun onNewIntent(intent: Intent) {}\n")));
  assert.ok(load("../app.config.js").expo.plugins.includes("./plugins/with-latest-link.js"));
});
