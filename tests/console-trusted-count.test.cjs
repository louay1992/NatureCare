// «زبون دائم وموثوق» in the console (20261206120000): the administration reads how many orders the customer received,
// in the mark's tooltip and in the order, with Arabic number agreement. Without the count (an older server) the words
// stay general.
const {test} = require('node:test');
const assert = require('node:assert/strict');

test('the console mark tells the administration how many orders the customer received', async () => {
  const {trustedFlag, trustedNote} = await import('../console-orders.js');
  const title = o => /title="([^"]*)"/.exec(trustedFlag({trusted_customer: true, ...o}))[1];
  assert.equal(title({delivered_count: 2}), 'زبون دائم وموثوق: استلم طلبين من قبل');
  assert.equal(title({delivered_count: 5}), 'زبون دائم وموثوق: استلم 5 طلبات من قبل');
  assert.equal(title({delivered_count: 11}), 'زبون دائم وموثوق: استلم 11 طلباً من قبل');
  assert.equal(title({delivered_count: 100}), 'زبون دائم وموثوق: استلم 100 طلب من قبل');
  assert.equal(title({}), 'زبون دائم وموثوق: استلم طلبين أو أكثر من قبل');
  assert.match(trustedNote({trusted_customer: true, delivered_count: 5}), /استلم 5 طلبات من قبل\./);
});
