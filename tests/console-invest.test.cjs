// Admin console, investment centre: pure views. Money, eligibility and limits stay server decisions; these tests only
// check what the console draws from the shapes of docs/investment/server-contract.md (section 5).
const {test} = require('node:test');
const assert = require('node:assert/strict');

test('the investments route is the investment centre with its eleven destinations, not the requirements placeholder', async () => {
  const {blankData} = await import('../console-model.js');
  const {renderPage} = await import('../console-views.js');
  // Its files come when the section is opened (console-parts.js).
  await (await import('../console-parts.js')).bring('invest');
  // No invest slice at all: the page must still draw (older state objects, the menu test).
  const html = renderPage({data: blankData(), route: 'investments', loaded: true, filters: {}, query: ''});
  assert.ok(!html.includes('مساحة متطلبات'), 'the static placeholder is gone');
  const tabs = [...html.matchAll(/data-action="inv-tab" data-value="([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(tabs, ['overview', 'deposits', 'wallets', 'positions', 'campaigns', 'baskets', 'sales', 'coverage', 'settlements', 'settings', 'log']);
});
