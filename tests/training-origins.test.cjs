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
  for (const foreign of ['http://captain.nature-care.net', 'https://captain.nature-care.net.evil.test', 'https://web.nature-care.net', 'https://dashboard.nature-care.net.evil.test']) {
    const refused = await preflight(foreign);
    assert.equal(refused.headers.get('access-control-allow-origin'), null, foreign);
  }
});

test('the captain login screen can train but cannot use the console API', async () => {
  const origin = 'https://captain.nature-care.net';
  const response = await preflight(origin);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.equal(response.headers.get('access-control-allow-headers'), 'content-type');
  const { default: training } = await import('../netlify/functions/training.mjs');
  for (const action of ['create', 'users', 'toggle', 'team-directory', 'save-team', 'other']) {
    const blocked = await training(new Request('https://dashboard.nature-care.net/api/training', {
      method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ action })
    }));
    assert.equal(blocked.status, 403, action);
  }
});
