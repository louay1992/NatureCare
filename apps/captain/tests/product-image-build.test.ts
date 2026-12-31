import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
const requireFromApp = createRequire(import.meta.url);
const { transformSync } = requireFromApp("@babel/core");

test("Expo builds defer product rows only, preserving RN proof, camera and logo imports", () => {
  function compile(screen: string, platform: string) {
    return transformSync('import { Image, FlatList, ScrollView, View } from "react-native"; export const Row = () => <View><Image/><FlatList/><ScrollView/></View>;', {
      cwd: app, filename: resolve(app, "src/ui", screen + ".tsx"), caller: { name: "metro", platform }, babelrc: false,
    }).code as string;
  }
  for (const os of ["web", "android"]) {
    const list = compile("StockScreen", os);
    assert.match(list, /ViewportImage/);
    assert.match(list, /ViewportList/);
    assert.match(list, /ViewportScrollView/);
    assert.match(compile("goodsParts", os), /ViewportList/);
    assert.match(compile("ItemPicture", os), /ViewportImage/);
    const kit = compile("../../../../packages/naturecare-ui/src/leaf/Picture", os);
    assert.match(kit, /ViewportImage/);
    assert.doesNotMatch(kit, /ViewportList/);
    for (const file of ["PaymentRequests","ShippingReceiptCapture","PhonePages","PeerProof"])
      assert.doesNotMatch(compile(file, os), /ImageWindow|ViewportImage|ViewportList/);
  }
});
