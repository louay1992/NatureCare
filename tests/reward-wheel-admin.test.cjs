const { test } = require('node:test');
const assert = require('node:assert/strict');
const ui = import('../console-club-views.js');

test('campaign funding includes every voucher, costs points and reserves the highest alternative once', async () => {
  const { wheelFunding } = await ui;
  const draft = {
    condition: 'orders', milestone: 'choice', guarantee_quantity: '5', overhead: '40.10',
    prizes: [
      { kind: 'delivery_min', quantity: '1', unit_cost: '8' },
      { kind: 'points', quantity: '2', unit_cost: '5.30', value: '100' },
      { kind: 'cash', quantity: '10', value: '7.15' },
      { kind: 'invoice_percent', quantity: '1', value: '15', max_invoice: '90.10' },
      { kind: 'gift_min', quantity: '2', unit_cost: '20' },
      { kind: 'product_credit', quantity: '1', value: '30' },
      { kind: 'product_amount', quantity: '1', value: '15' },
      { kind: 'cash', role: 'special', quantity: '123', value: '20' },
      { kind: 'cash', role: 'special', quantity: '456', value: '45' },
      { kind: 'product_delivery', role: 'special', unit_cost: '50', wheel_stock: 'yes', sale_profit: '30', units: '2' },
    ],
  };
  const result = wheelFunding(draft);
  assert.deepEqual(result.items.map(p => p.unit_cost), [8, 5.3, 7.15, 13.52, 20, 30, 15, 20, 45, 60]);
  assert.deepEqual(result.items.slice(-3).map(p => p.quantity), [5,5,5]);
  assert.equal(result.stock, 18);
  assert.equal(result.cash, 29650);
  assert.equal(result.regular, 18862);
  assert.equal(result.special, 30000);
  assert.equal(result.total, 52872);
  draft.prizes.at(-1).wheel_stock = 'no';
  assert.equal(wheelFunding(draft).special, 25000);
});

test('campaign report distinguishes the grace window, protected turns and confirmed expenditure', async () => {
  const { rewardWheels } = await ui;
  const row = {
    title: '<demo>', condition: 'orders', state: 'active', starts_at: '2032-01-01T00:00:00Z', ends_at: '2032-02-01T00:00:00Z',
    reserved_spins: 3, budget_total: 1200, spent_total: 300, draws_count: 5, pending_count: 1, cash_budget: 700,
    bloom: { season: 'winter', grace_days: 5, max_spins: 3, budget: 1500, guarantee_at: 3, early_from: 2, early_percent: 3 },
    prizes: [{ role: 'grand', kind: 'cash', quantity: 7, remaining: 6, label: '<unsafe>' }],
  };
  const render = now => rewardWheels({status:'ready',rows:[row]}, {editable:true,now:Date.parse(now)});
  const report = render('2032-02-02T00:00:00Z');
  assert.match(report, /مهلة التدوير/);
  assert.match(report, /التدويرات المنفّذة<\/dt><dd>5/);
  assert.match(report, /بانتظار اختيار الهدية<\/dt><dd>1/);
  assert.match(report, /المتبقي من الميزانية<\/dt><dd>1,200/);
  assert.doesNotMatch(report, /<unsafe>|<demo>|close-reward-wheel/);
  row.special_held = 1;
  row.regular_held = 1;
  row.reserved_spins = 0;
  assert.doesNotMatch(render('2032-02-02T00:00:00Z'), /close-reward-wheel/);
  const ended = render('2032-02-06T00:00:00Z');
  assert.match(ended, /close-reward-wheel/);
  assert.match(ended, /دورات انتهت دون سحب/);
  row.bloom = null;
  assert.match(render('2032-01-15T00:00:00Z'), /دورة لكل مسوّقة مؤهلة/);
});
