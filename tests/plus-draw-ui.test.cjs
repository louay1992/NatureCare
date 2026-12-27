const test = require("node:test");
const assert = require("node:assert/strict");

test("Plus editor compares thresholds on one sample and sends only the chosen rule", async () => {
  const { drawExample, prepareDraw } = await import("../console-plus-draw.js");
  assert.deepEqual(drawExample({ min: 500, rule: "order" }), { sales: 4175, tickets: 5 });
  assert.deepEqual(drawExample({ min: 500, rule: "sum" }), { sales: 4175, tickets: 8 });
  const data = {
    name: "  قرعة الأسبوع ",
    rule: "sum",
    min: 500,
    repeat: "weekly",
    double: true,
    start: "2027-01-02T09:00",
    end: "2027-01-08T18:00",
    close: "2027-01-08T20:00",
    draw: "2027-01-08T20:30",
    show: "2027-01-08T21:00",
    doubleProduct: "a",
    doubleStart: "2027-01-03T11:00",
    doubleEnd: "2027-01-04T11:00",
    prizes: [
      { name: "قديم", count: 1, productId: "a", type: "product" },
      { name: "نقاط", count: 3, productId: "a", type: "points" },
    ],
  };
  const catalogue = [{ id: "a", name: "اسم المنتج" }];
  const cfg = prepareDraw(data, catalogue);
  assert.equal(cfg.name, "قرعة الأسبوع");
  assert.equal(cfg.start, "2027-01-02T06:00:00.000Z");
  assert.equal(cfg.show, "2027-01-08T18:00:00.000Z");
  assert.equal(cfg.doubleName, "اسم المنتج");
  assert.equal(cfg.doubleEnd, "2027-01-04T08:00:00.000Z");
  assert.equal(cfg.prizes[0].name, "اسم المنتج");
  assert.equal(cfg.prizes[1].productId, null);
  assert.equal(data.prizes[0].name, "قديم");
  assert.equal("tickets" in cfg, false);
  const simple = prepareDraw({ ...data, double: false }, catalogue);
  assert.deepEqual(
    [simple.doubleProduct, simple.doubleName, simple.doubleStart, simple.doubleEnd],
    [null, null, null, null],
  );
  assert.throws(() => prepareDraw({ ...data, draw: "2027-02-31T12:00" }, catalogue));
});

test("Plus console keeps a request ID across attempts, rejects broken replies and never publishes on creation", async () => {
  const { clubApi } = await import("../console-club-api.js");
  const calls = [];
  const ctl = clubApi({
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (calls.length === 1) return null;
      return { id: "round", cfg: { prizes: [] }, result: [], rounds: [] };
    },
  });
  const draft = { cfg: { name: "الدورة" }, request: "operation" };
  await assert.rejects(ctl.plusDraw("create", null, draft));
  assert.equal((await ctl.plusDraw("create", null, draft)).id, "round");
  assert.deepEqual(calls[0], ["admin_plus_draw", { p_action: "create", p_campaign: null, p_data: draft }]);
  assert.deepEqual(calls[1], calls[0]);
  assert.equal(calls.length, 2);
});
