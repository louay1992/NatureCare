// In-process Edge tests must never let automatic diagnostics reach a network service.
const assert = require('node:assert/strict');

exports.mockEdgeDiagnostics = function mockEdgeDiagnostics() {
  const previous = globalThis.fetch;
  const events = [], unexpected = [];
  globalThis.fetch = (input, init) => {
    try {
      const url = typeof input === 'string' ? input : input.url;
      assert.equal(url, 'https://example.supabase.co/rest/v1/rpc/diagnostics_ingest');
      assert.equal(init?.method, 'POST');
      const body = JSON.parse(init.body);
      assert.equal(body.p_event.app, 'server');
      assert.equal(body.p_event.category, 'server_failure');
      events.push(body.p_event);
      return Promise.resolve(Response.json({accepted: true}));
    } catch (error) {
      unexpected.push(error.message);
      return Promise.reject(error);
    }
  };
  return {events, restore() {
    globalThis.fetch = previous;
    assert.deepEqual(unexpected, [], 'all Node fetch calls were isolated diagnostic transport calls');
  }};
};
