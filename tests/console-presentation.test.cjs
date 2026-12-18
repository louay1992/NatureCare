const { test } = require('node:test')
const assert = require('node:assert/strict')
const presentation = import('../console-presentation.js')

test('Each permitted destination appears once, including a future unknown entry', async () => {
  const { organize } = await presentation
  const { ROUTES } = await import('../console-model.js')
  const rows = [...ROUTES, ['telecom'], ['future']]
  for (const list of [rows, rows.slice(2, 4), [['telecom']], []]) {
    const actual = organize(list).flatMap(([, routes]) => routes.map(([key]) => key))
    assert.deepEqual(actual.sort(), list.map(([key]) => key).sort())
  }
})

test('Untrusted saved preferences cannot inject style names or hide controls', async () => {
  const { readStyle } = await presentation
  const baseline = {
    style: 'modern',
    density: 'comfortable',
    accent: 'forest',
    text: 'normal',
    motion: 'auto',
  }
  for (const entry of [null, [], { style: '__proto__', motion: 1, accent: 'black', density: true, text: {} }])
    assert.deepEqual(readStyle(entry), baseline)
  for (const style of ['modern', 'minimal', 'glass', 'dark'])
    assert.equal(readStyle({ ...baseline, style }).style, style)
  assert.equal(readStyle({ density: 'compact', text: 'large' }).text, 'large')
})

test('Arabic quick search uses server order filters without broadening ambiguous names', async () => {
  const { orderShortcut, searchDigits } = await presentation
  const areas = [{ id: 'a', name: 'المزة' }]
  assert.equal(searchDigits('٩٠٠١ ۱۲۳'), '9001 123')
  assert.deepEqual(orderShortcut('طلبات المزة المتأخّرة', areas).filters, { stale: true, area: 'a' })
  assert.deepEqual(orderShortcut('الطلبات المتأخرة في المزة', areas).filters, { stale: true, area: 'a' })
  assert.deepEqual(orderShortcut('الطلبات المتأخره', areas).filters, { stale: true })
  assert.deepEqual(orderShortcut('بانتظار الإسناد', areas).filters, { statuses: ['waiting'] })
  assert.equal(orderShortcut('طلبات منطقة أخرى المتأخرة', areas), null)
  assert.equal(orderShortcut('طلبات المزة المتأخرة', areas.concat([{ id: 'b', name: 'المزة' }])), null)
  assert.equal(orderShortcut('9001', areas), null)
})
