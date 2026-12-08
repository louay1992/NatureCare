// The training API trusts only NatureCare's own console and the marketer studio preview. captain.nature-care.net
// belongs to another project (owner, 7 December 2026), and the marketer app never calls /api/training.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const preflight = async (origin) => {
  const { default: training } = await import('../netlify/functions/training.mjs');
  return training(new Request('https://naturecare-operations.netlify.app/api/training', { method: 'OPTIONS', headers: { origin } }));
};

test('the training API grants CORS to the console and refuses domains NatureCare does not trust', async () => {
  const console = await preflight('https://dashboard.nature-care.net');
  assert.equal(console.status, 204);
  assert.equal(console.headers.get('access-control-allow-origin'), 'https://dashboard.nature-care.net');
  for (const foreign of ['https://captain.nature-care.net', 'https://web.nature-care.net', 'https://dashboard.nature-care.net.evil.test']) {
    const refused = await preflight(foreign);
    assert.equal(refused.headers.get('access-control-allow-origin'), null, foreign);
  }
});
