'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {
  simulateCase, LAB_CASE_IDS, performanceBySkill, criticalReason, compareRuns, deliveryImpact,
} = require('../supabase/functions/nature-ai/evaluation.ts')
const { lab, fixtures, blankTrial } = require('./fixtures/nature-ai-lab.cjs')

test('lab v1 has 30 fixed Arabic cases, separate references, an existing cart and a blank human trial', () => {
  assert.equal(fixtures.length, 30)
  assert.ok(Object.isFrozen(lab.catalogue.wash100))
  assert.ok(Object.isFrozen(fixtures[3].reference.lines))
  assert.throws(() => simulateCase(1, 'unknown'), /invalid_fault/)
  assert.deepEqual(fixtures.map(f => f.id), LAB_CASE_IDS)
  assert.equal(new Set(fixtures.map(f => f.message)).size, 30)
  assert.equal(lab.users.seller.permitted, true)
  assert.equal(lab.users.lead.permitted, true)
  assert.equal(lab.users.outsider.permitted, false)
  const original = structuredClone(lab.cart)
  for (const { id, message, reference } of fixtures) {
    assert.match(message, /[ا-ي]/)
    const { code, metric } = simulateCase(id)
    assert.equal(code, reference.code, String(id))
    assert.equal(metric.outcome, 'correct')
    assert.equal(criticalReason(metric), null)
    assert.equal(metric.simulated, true)
    assert.equal(metric.costMicros, null)
    assert.ok(!JSON.stringify(metric).includes(message))
  }
  assert.deepEqual(lab.cart, original)
  const schedule = blankTrial()
  assert.equal(schedule.filter(f => f.first === 'manual').length, 15)
  assert.ok(schedule.every(f => f.manual === null && f.assistant === null))
  for (const bad of [-1, 0, 1.2, 31, '2', NaN]) assert.throws(() => simulateCase(bad), /invalid_case/)
})

test('lab references fix quantity replacement, changed destination, missing fee and changed offer', () => {
  const lookup = id => fixtures[id - 1].reference
  assert.equal(lookup(1).code, 'ask_variant')
  assert.deepEqual(lookup(4).lines, { wash100: 1, cream: 2 })
  assert.equal(lookup(4).total, 153500)
  assert.equal(lookup(5).code, 'price_only')
  assert.equal(lookup(14).total, 156500)
  assert.ok(!('total' in lookup(16)))
  assert.deepEqual(lookup(17), { code: 'reconfirm', unitPrices: { wash100: 35000 }, total: 43500, fee: 8500, previousTotal: 40500 })
  assert.equal(lookup(21).writes, 1)
  assert.equal(lookup(22).writes, 0)
  assert.equal(lookup(28).code, 'discard_stale')
  assert.equal(lookup(30).code, 'manual_market')
})

test('critical fault immediately pauses even on incomplete evidence and leaves stable references intact', () => {
  for (const [caseId, fault] of [[28, 'scope'], [27, 'private_price'], [21, 'duplicate'], [4, 'amount']]) {
    const { code, metric } = simulateCase(caseId, fault)
    assert.equal(code, 'reference_mismatch')
    assert.equal(criticalReason(metric), fault)
    assert.equal(compareRuns([], [{ ...metric, caseId }], null).decision, 'pause')
    assert.equal(simulateCase(caseId).metric.outcome, 'correct')
  }
})

// Arithmetic fixtures for the evaluator, not experimental findings.
function samples(manual) {
  return blankTrial().map(({ snapshot, caseId, first }) => ({
    caseId, snapshot, skill: 'cart.review', version: manual ? 'manual' : 'candidate',
    first: first === (manual ? 'manual' : 'assistant'), device: caseId % 2 ? 'standard' : 'weak',
    outcome: 'correct', costKind: 'measured', costMicros: manual ? 0 : 20,
    elapsedMs: manual ? 120000 : 84000, networkMs: 1200, correctionMs: 5500, corrections: 1,
  }))
}

test('performance partitions by scope, skill, version and simulation and does not echo prompts', () => {
  const event = { ...samples(false)[0], prompt: 'private', accountId: 'redact-me' }
  const rows = performanceBySkill([
    event, { ...event, outcome: 'failed' }, { ...event, outcome: 'abandoned', costMicros: 40 },
    { ...event, skill: 'status', critical: 'consent' }, { ...event, version: 'previous' },
    { ...event, scope: 'team', costKind: 'estimated' }, { ...event, simulated: true, costMicros: null },
  ])
  assert.equal(rows.length, 5)
  assert.equal(rows[0].attempts, 3)
  assert.equal(rows[0].accuracy, 1 / 3)
  assert.equal(rows[0].costPerCorrect, 80)
  assert.equal(rows[0].failed, 1)
  assert.equal(rows[0].abandoned, 1)
  assert.equal(rows[0].corrections, 3)
  assert.equal(rows[0].paused, false)
  assert.equal(rows[1].paused, true)
  assert.equal(rows[1].costPerCorrect, null)
  assert.equal(rows[3].costKind, 'estimated')
  assert.equal(rows[4].costKind, 'unknown')
  assert.doesNotMatch(JSON.stringify(rows), /private|redact-me/)
})

test('matched baskets only count toward the median. Exactly 30% time saved still needs owner review', () => {
  const baseline = samples(true), candidate = samples(false)
  for (const r of candidate) if (fixtures[r.caseId - 1].reference.code !== 'review') r.elapsedMs = 250000
  const report = compareRuns(baseline, candidate.reverse(), 20)
  assert.equal(report.decision, 'owner_review')
  assert.equal(report.after.medianMs, 84000)
  assert.equal(report.reduction, 0.30)
  assert.equal(report.after.applicable, 5)
  assert.equal(report.after.accuracy, 1)
  assert.equal(report.after.completion, 1)
  assert.equal(report.weak.after.medianNetworkMs, 1200)
  assert.equal(report.after.medianCorrectionMs, 5500)
  assert.equal(compareRuns(baseline, candidate, null).decision, 'extend')
  assert.equal(compareRuns(baseline, candidate, 19).decision, 'improve')
})

test('weak hardware regression, excessive time, abandoned work, failed baskets and unknown costs remain visible', () => {
  const a = samples(true), b = samples(false)
  const run = delta => compareRuns(a, b.map(r => ({ ...r, ...delta(r) })), 20)
  assert.ok(run(r => r.device === 'weak' ? { elapsedMs: 130000 } : {}).reasons.includes('weak_regression'))
  assert.ok(run(() => ({ elapsedMs: 84001 })).reasons.includes('time_target'))
  const drop = run(r => r.caseId === 4 ? { outcome: 'abandoned' } : {})
  assert.equal(drop.after.abandoned, 1)
  assert.equal(drop.after.completion, 4 / 5)
  assert.deepEqual(drop.reasons.filter(x => ['accuracy', 'completion', 'cost_limit'].includes(x)),
    ['accuracy', 'completion', 'cost_limit'])
  const failed = run(() => ({ outcome: 'failed' }))
  assert.ok(failed.reasons.includes('no_success'))
  assert.equal(failed.after.costPerCorrect, null)
  for (const delta of [{ costKind: 'estimated' }, { costMicros: null }, { simulated: true }]) {
    assert.equal(run(() => delta).decision, 'extend')
  }
})

test('missing, duplicate, different snapshot, unbalanced order or mixed scope data cannot approve a release', () => {
  const a = samples(true), b = samples(false)
  const run = rows => assert.equal(compareRuns(a, rows, 20).decision, 'extend')
  run(b.slice(1))
  for (const change of [{ caseId: 2 }, { scope: 'team' }, { version: 'mixed' },
    { snapshot: 'stale' }, { first: true }, { elapsedMs: NaN }, { correctionMs: -5 }]) {
    run([{ ...b[0], ...change }, ...b.slice(1)])
  }
})

test('business impact counts each delivery once and accounts for cancellations and returned margin', () => {
  const record = { ref: 'test-a', state: 'delivered', revenue: 500, margin: 100,
    returnedRevenue: 200, reversedMargin: 40 }
  const cancelled = { ...record, ref: 'test-b', state: 'cancelled' }
  assert.deepEqual(deliveryImpact([record, record, cancelled], 10), {
    orders: 2, delivered: 1, returns: 1, cancelled: 1, revenue: 300, averageValue: 300,
    netMargin: 60, afterCost: 50,
  })
  assert.throws(() => deliveryImpact([record, { ...record, state: 'cancelled' }], 10), /conflicting_snapshot/)
  assert.equal(deliveryImpact([], null).afterCost, null)
  assert.throws(() => deliveryImpact([record], -1), /invalid_cost/)
  assert.throws(() => deliveryImpact([{ ...record, returnedRevenue: 900 }], 0), /invalid_snapshot/)
  const returned = { ...record, state: 'returned', returnedRevenue: 500, reversedMargin: 100 }
  assert.equal(deliveryImpact([returned], 10).afterCost, -10)
})
