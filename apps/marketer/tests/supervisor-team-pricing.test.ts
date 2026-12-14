import test from "node:test";
import assert from "node:assert/strict";
import { additionalTeam, parseMargin, pricingSelection, teamSettings, type Catalog, type PriceRow } from "../src/live/supervisor/teamSettings.ts";

const first: PriceRow = { id: "p1", category: "عناية", name: "ورد", base: 100, before: 110, after: null, custom: false, margin: 10, family: false };
const second: PriceRow = { ...first, id: "p2", name: "زيت", before: 112, margin: 12, custom: true, family: true };
const catalog: Catalog = {
  team_id: "team", team: "فريق", margin: 10, min: 5, max: 15, scope: "catalog",
  revision: "initial", proposed: null, products: [first, second],
};

test("Arabic and Persian decimals are validated as typed, with no silent rounding or defaulting", () => {
  for (const [value, expected] of [["٥", 5], ["١٢٫٥٠", 12.5], ["۱۲,۷۵", 12.75], [" 15 ", 15]] as const) {
    assert.equal(parseMargin(value, catalog), expected);
  }
  for (const value of ["", " ", "10%", "1e1", "12,7,5", "12.123", "4.99", "15.01", "-10", "0x0a", "1 0"]) {
    assert.equal(parseMargin(value, catalog), null);
  }
  assert.equal(parseMargin("٠", { ...catalog, min: 0 }), 0);
});

test("a team draft preserves six digits with leading zeros, folds spaces and respects the limits", () => {
  const valid = { name: "فريق دمشق", code: "001024", margin: 9.5 };
  assert.deepEqual(additionalTeam("   فريق  دمشق  ", "٠٠١ ۰۲۴", "۹,٥", catalog), valid);
  for (const code of ["00001", "1234567", "١٢A٤٥٦"]) assert.equal(additionalTeam("دمشق", code, "10", catalog), null);
  assert.equal(additionalTeam(" أ ", "000001", "10", catalog), null);
  assert.equal(additionalTeam("دمشق", "000001", "20", catalog), null);
});

test("a default never sends a product list, and clearing a selection never changes the default", () => {
  assert.deepEqual(pricingSelection(catalog, "default", ["p1"], "12"), { scope: "default", products: null, margin: 12 });
  assert.equal(pricingSelection(catalog, "default", [], "10"), null);
  for (const ids of [[], ["stale"], ["p1", "p1"]]) assert.equal(pricingSelection(catalog, "selected", ids, "12"), null);
  assert.equal(pricingSelection(catalog, "selected", ["p2"], "12"), null);
  assert.equal(pricingSelection(catalog, "inherit", ["p1", "p2"], ""), null);
  assert.equal(pricingSelection({ ...catalog, margin: 25 }, "inherit", ["p2"], ""), null);
  assert.deepEqual(pricingSelection(catalog, "inherit", ["p2"], "12"), { scope: "inherit", products: ["p2"], margin: null });
});

test("a write is bound to the exact team, scope, products, rate and server review even after the screen selection changes", async () => {
  const ids = ["p1", "p2"];
  const choice = pricingSelection(catalog, "selected", ids, "١٢٫٥");
  assert.ok(choice);
  const review = { ...catalog, scope: "selected", proposed: 12.5, revision: "seen", products: catalog.products.map(p => ({ ...p, after: 112.5 })) };
  const writes: unknown[] = [];
  const settings = teamSettings(async <T>(name: string, args?: Record<string, unknown>) => {
    if (name === "supervisor_team_pricing") return review as T;
    writes.push({ name, args });
    return { team_id: "team", scope: "selected", revision: "seen", margin: 12.5 } as T;
  });
  const result = await settings.review("team", choice);
  ids.length = 0;
  assert.equal(writes.length, 0);
  await settings.apply(result);
  assert.deepEqual(writes, [{ name: "supervisor_apply_pricing", args: {
    p_team: "team", p_scope: "selected", p_products: ["p1", "p2"], p_margin: 12.5, p_revision: "seen",
  } }]);
  await assert.rejects(settings.review("other", choice));
  for (const wrong of [{ ...review, products: [] }, { ...review, proposed: 13 }, { ...review, revision: null }]) {
    const client = teamSettings(async <T>() => wrong as T);
    await assert.rejects(client.review("team", choice));
    await assert.rejects(client.apply(result));
  }
});

test("a team request retries with its original server id and only acknowledges that request", async () => {
  const draft = { name: "فريق", code: "001024", margin: 10 };
  const writes: unknown[] = [];
  const settings = teamSettings(async <T>(name: string, args?: Record<string, unknown>) => {
    if (name === "supervisor_team_code_check") return { code: draft.code, ok: true } as T;
    writes.push({ name, args });
    if (writes.length === 1) throw Error("offline");
    return { pending_team_requests: [{ id: "request", name: draft.name, join_code: draft.code, status: "pending" }] } as T;
  });
  await settings.checkCode("team", draft.code);
  await assert.rejects(settings.checkCode("team", "000001"));
  await assert.rejects(settings.submit("request", draft), /offline/);
  assert.equal((await settings.submit("request", draft)).status, "pending");
  assert.deepEqual(writes[0], writes[1]);
  await assert.rejects(settings.submit("other", draft));
  await assert.rejects(settings.submit("request", { ...draft, code: "000001" }));
});
