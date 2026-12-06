import test from "node:test";
import assert from "node:assert/strict";
import { dragHintText } from "../src/live/plus/portal/hint.ts";

// The first drag's hint offers the throw only when a fast release would throw now (never with reduced motion, «ثابتة»
// or TalkBack, where a fast drag is an ordinary drag).
test("the drag hint offers the throw only when a throw can happen", () => {
  assert.equal(dragHintText(true), "اسحبي لتغيير المكان أو ارميه");
  assert.equal(dragHintText(false), "اسحبي لتغيير المكان");
  assert.ok(!dragHintText(false).includes("ارم"));
});
