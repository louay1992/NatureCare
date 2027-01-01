import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const app = fileURLToPath(new URL("../", import.meta.url));
const requireFromApp = createRequire(import.meta.url);
const { transformSync } = requireFromApp("@babel/core");
const leaf = "../../packages/naturecare-ui/src/leaf/";

for (const platform of ["android", "web"]) {
  test("Expo " + platform + " uses explicit product imports and keeps proof, camera and logo imports intact", () => {
    function compile(module: string) {
      const filename = resolve(app, module + ".tsx");
      return transformSync(readFileSync(filename, "utf8"), {
        cwd: app, filename, caller: { name: "metro", platform }, babelrc: false,
        presets: [requireFromApp("expo/internal/babel-preset")],
      }).code as string;
    }
    for (const file of ["ItemPicture", "ReplyPage", "OrderPageWindows"]) {
      assert.match(compile("src/ui/" + file), /ViewportImage/, file);
    }
    for (const file of ["Orders", "goodsParts", "sale/Gallery", "sale/MySales"]) {
      assert.match(compile("src/ui/" + file), /ViewportList/, file);
    }
    assert.match(compile("src/ui/StockScreen"), /PageRows/);
    assert.match(compile(leaf + "Page"), /ViewportScrollView/);
    const picture = compile(leaf + "Picture");
    assert.match(picture, /ViewportImage/);
    assert.doesNotMatch(picture, /ViewportList/);
    for (const file of ["PaymentRequests", "ShippingReceiptCapture", "PhonePages", "PeerProof"]) {
      assert.doesNotMatch(compile("src/ui/" + file), /ImageWindow|ViewportImage|ViewportList/, file);
    }
  });
}
