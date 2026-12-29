import { test } from "node:test";
import assert from "node:assert/strict";
import { nearPageEnd } from "../src/live/supervisor/pageEnd.ts";

test("Jasmine team paging waits for layout, and only requests at the visible trailing edge", () => {
  assert.equal(nearPageEnd({ viewport: 0, content: 200, offset: 180 }), false);
  assert.equal(nearPageEnd({ viewport: 640, content: 0, offset: 0 }), false);
  assert.equal(nearPageEnd({ viewport: 640, content: 580, offset: 0 }), true);
  assert.equal(nearPageEnd({ viewport: 640, content: 1200, offset: -55 }), false);
  assert.equal(nearPageEnd({ viewport: 640, content: 1200, offset: 340 }), true);
  assert.equal(nearPageEnd({ viewport: 640, content: 3400, offset: 340 }), false);
  assert.equal(nearPageEnd({ viewport: 1400, content: 1850, offset: 209 }), false);
  assert.equal(nearPageEnd({ viewport: 1400, content: 1850, offset: 210 }), true);
});
