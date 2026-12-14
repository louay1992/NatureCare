import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { personalCartAccess, personalShopOpen } from "../src/live/personalAccess.ts";
import { activeSupervisor, sellerWorkspace, saleRpc } from "../src/live/supervisor/storefront.ts";
import { cachedWorkspaceUsable } from "../src/live/workspaceLoad.ts";
import { newerRelease, checkRelease, releaseFeed } from "../src/live/updates/releases.ts";

const supervisor = { role: "supervisor", membership: null, supervision: { state: "active", teams: [{ id: "real" }] } };
const marketer = { role: "marketer", membership: "approved" };
test("only the correct live assignment can open the shared supervisor storefront", () => {
  assert.ok(sellerWorkspace(true, supervisor));
  assert.ok(sellerWorkspace(false, marketer));
  assert.ok(!sellerWorkspace(true, marketer));
  assert.ok(!sellerWorkspace(false, supervisor));
  assert.ok(!sellerWorkspace(true, { ...supervisor, must_change_password: true }));
  assert.ok(!activeSupervisor({ ...supervisor, role: "manager" }));
  assert.ok(!activeSupervisor({ ...supervisor, supervision: { state: "active", teams: [] } }));
  for (const state of ["pending", "rejected", "suspended", "inactive", ""]) {
    assert.ok(!sellerWorkspace(true, { ...supervisor, membership: "approved", supervision: { ...supervisor.supervision, state } }));
  }
});
test("the supervisor uses the same screens and choices with her own quote and submission contracts", () => {
  for (const options of [true, false]) {
    assert.deepEqual(saleRpc(true, options), { quote: "supervisor_quote_sale", submit: "supervisor_submit_sale" });
    assert.deepEqual(saleRpc(false, options), { quote: "commerce_quote_order" + (options ? "_v2" : ""), submit: "commerce_submit_order" + (options ? "_v2" : "") });
  }
  const read = (file: string) => readFileSync(new URL("../src/live/" + file + ".tsx", import.meta.url), "utf8");
  assert.match(read("App"), /<Shell[\s\S]*teamSpace=\{supervisorView && activeSupervisor/);
  const shell = read("Shell");
  for (const name of ["HomeScreen", "OrdersScreen", "AccountScreen", "ProgrammeScreen"]) assert.ok(shell.includes("<" + name), name);
  assert.match(shell, /locks\.wallet && !await confirmOnDevice\("فتح إدارة الفريق/);
  assert.doesNotMatch(read("supervisor/SupervisorApp"), /SaleScreen/);
});
test("the two caches are isolated by variant, session, expiry and role", () => {
  const prior = { at: 123, sessionId: "A", supervisorSale: true, snapshot: { profile: { role: "supervisor" } } };
  const session = { id: "A", verified: false, expiresAt: 60, supervisorBuild: true };
  assert.ok(cachedWorkspaceUsable(prior, session, 4000));
  assert.ok(!activeSupervisor(prior.snapshot.profile));
  assert.ok(!cachedWorkspaceUsable(prior, { ...session, supervisorBuild: false }, 4000));
  assert.ok(!cachedWorkspaceUsable(prior, { ...session, id: "B" }, 4000));
  assert.ok(!cachedWorkspaceUsable(prior, session, 60000));
  assert.ok(!cachedWorkspaceUsable({ ...prior, snapshot: { profile: marketer } }, session, 4000));
  assert.ok(!cachedWorkspaceUsable({ ...prior, supervisorSale: false, snapshot: { profile: marketer } }, session, 4000));
});
function release(name: "Supervisor" | "Marketer", version: string) {
  const tag = name.toLowerCase() + "-v" + version;
  const file = "NatureCare-" + name + "-" + version + ".apk";
  return { draft: false, prerelease: false, tag_name: tag, assets: [{ name: file, state: "uploaded", size: 92000000,
    digest: "sha256:" + "1".repeat(64), browser_download_url: "https://github.com/louay1992/NatureCare/releases/download/" + tag + "/" + file }] };
}
test("a mixed feed never offers a cross-package install or a downgrade", async () => {
  const sup = release("Supervisor", "1.1.0"), shop = release("Marketer", "1.9.0");
  assert.equal(newerRelease([sup, shop], 10000, "supervisor")?.code, 10100);
  assert.equal(newerRelease([sup, shop], 10100, "supervisor"), null);
  assert.equal(newerRelease([sup, shop], 10000)?.code, 10900);
  assert.equal(newerRelease([shop, { ...sup, assets: shop.assets }], 10000, "supervisor"), null);
  assert.equal(newerRelease([{ ...sup, draft: true }], 10000, "supervisor"), null);
  const answer = await checkRelease(10000, async (url) => {
    assert.equal(url, releaseFeed);
    return new Response(JSON.stringify([sup, shop]));
  }, "supervisor");
  assert.equal(answer?.version, "1.1.0");
});
test("balance offers and history use the shared cart only with a real team", () => {
  assert.ok(personalCartAccess({ role: "marketer" }));
  assert.ok(personalCartAccess({ role: "supervisor", team_id: "primary" }, true));
  assert.ok(!personalCartAccess({ role: "supervisor", team_id: "primary" }));
  assert.ok(!personalCartAccess({ role: "marketer", team_id: "primary" }, true));
  assert.ok(!personalCartAccess({ role: "supervisor", team_id: null }, true));
  assert.ok(!personalCartAccess({ role: "manager", team_id: "team" }));
  assert.ok(personalShopOpen({ enabled: false, held: 1000 }));
  assert.ok(!personalShopOpen({ enabled: false, held: 0 }));
});
