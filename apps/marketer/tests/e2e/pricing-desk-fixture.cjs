/* The server's answers for «أسعار زبائني» in the journeys that run without it. The real rules are in the SQL chain's own
 * tests, and tests/e2e/pricing-showcase.cjs runs the screens on them; this one only keeps the shape and the same sums. */
const LIMITS = [1000, 2000, 3000, 4000, 5000];
const PLANS = [["بيع أسرع", [8, 7, 6, 5, 4, 3]], ["توازن", [12, 11, 10, 9, 8, 7]], ["ربح أعلى", [18, 16, 14, 12, 10, 9]]];

exports.createPricingDesk = ({ catalog, profits, pinned = new Set() }) => {
  let undo = null, reads = 0;
  const applied = {}, writes = [], choices = {};
  const desk = () => ({
    book: { revision: 4, percent: PLANS.map(([name, values]) => ({ name, limits: LIMITS, values })) },
    guidance: catalog.price_guidance ?? { revision: 1, enabled: false, bands: [], skip: [], open: [], categories: [] },
    prefs: Object.fromEntries(Object.entries(profits.get()).map(([id, amount]) => [id, [amount, pinned.has(id), "1", choices[id]?.base, choices[id]?.source]])),
    undo: undo && { ticket: undo.ticket, seconds: 600, count: undo.count }, templates: [], applied, auto: null,
  });
  return {
    reads: () => reads, writes,
    /** Answers one of the pricing calls, or nothing when the path is another call. */
    answer(path, body) {
      if (path.endsWith("/seller_pricing_desk")) { reads++; return desk(); }
      if (path.endsWith("/seller_save_item_choice")) {
        const {id, amount, base, source} = body.p;
        if (pinned.has(id)) return {...desk(), status: "changed"};
        choices[id] = {base, source};
        profits.set({...profits.get(), [id]: amount});
        return {...desk(), status: "ok"};
      }
      if (path.endsWith("/seller_apply_plan")) {
        const p = body.p; writes.push(p);
        const before = profits.get(), next = { ...before };
        let count = 0;
        for (const row of catalog.products) {
          if ((p.scope && row.category_id !== p.scope) || (pinned.has(row.id)&&!p.release_pins?.[row.id]) || row.offer) continue;
          const at = LIMITS.findIndex(limit => row.price <= limit), rate = p.plan.values[at < 0 ? LIMITS.length : at];
          const amount = Math.min(Math.round(row.price * rate / 100), Math.floor(row.max_profit));
          if (next[row.id] !== amount) { next[row.id] = amount; count++; }
        }
        if (count !== p.expect.count) return { ...desk(), status: "changed", reason: "prices" };
        profits.set(next);
        const released=Object.keys(p.release_pins??{});
        released.forEach(id=>pinned.delete(id));
        undo = { ticket: p.op, count, before,released };
        applied[p.scope || ""] = { slot: p.slot ?? null, base: p.base ?? null, limits: LIMITS, values: p.plan.values, count, products: count, template: null, at: new Date().toISOString() };
        return { ...desk(), status: "ok", count, products: count, released:released.length,ticket: p.op };
      }
      if (path.endsWith("/seller_undo_pricing")) {
        const { count } = undo;
        undo.released.forEach(id=>pinned.add(id));profits.set(undo.before); undo = null;
        return { ...desk(), status: "ok", restored: count, kept: 0 };
      }
      if (path.endsWith("/seller_pin_prices")) {
        for (const id of body.p_products) body.p_pinned ? pinned.add(id) : pinned.delete(id);
        return desk();
      }
    },
  };
};
