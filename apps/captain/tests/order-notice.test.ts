import { test } from "node:test";
import assert from "node:assert/strict";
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
