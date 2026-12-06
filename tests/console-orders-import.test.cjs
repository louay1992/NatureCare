// Admin console, orders import: «إعادة استيراد الملف نفسه لا تكرر الطلبات المستوردة». The import key comes from the
// file's bytes, so a copy downloaded or saved again (another name, another modification time) still gives the same
// request ids and the server returns the orders already created.
const {test} = require('node:test');
const assert = require('node:assert/strict');

test('the import key depends on the bytes of the file only', async () => {
  const {importSignature, importRequestId} = await import('../console-orders.js');
  const bytes = text => new TextEncoder().encode(text).buffer;
  const first = await importSignature(bytes('the same orders'));
  const copy = await importSignature(bytes('the same orders'));
  assert.equal(first, copy, 'the same bytes give the same key');
  assert.notEqual(await importSignature(bytes('one order changed')), first, 'other bytes give another key');
  assert.equal(await importRequestId(first, 'A1'), await importRequestId(copy, 'A1'));
  assert.notEqual(await importRequestId(first, 'A1'), await importRequestId(first, 'B7'), 'each order in the file has its own id');
});
