import type { Direction, Question } from './dialogue.ts'
import { CASES, checkFixture, LAB_SNAPSHOT, type LabFault } from './lab.ts'

export const LAB_CASE_IDS = Object.freeze(CASES.map((_, index) => index + 1))

// Server observations only. Do not accept reports from clients or language models.
export type Metric = {
  skill: string
  version: string
  scope?: 'personal' | 'team' | 'admin'
  outcome: 'correct' | 'incorrect' | 'failed' | 'abandoned'
  elapsedMs: number
  costKind: 'measured' | 'estimated' | 'unknown'
  costMicros: number | null
  corrections?: number
  networkMs?: number
  correctionMs?: number
  critical?: LabFault | 'consent' | 'privacy' | 'unsupported_market'
  simulated?: boolean
}

export function criticalReason(event: Metric) {
  return event.critical ?? null
}

export function simulateCase(caseId: number, fault?: LabFault): { code: string; metric: Metric } {
  const started = performance.now()
  const result = checkFixture(caseId, fault)
  return {
    code: result.code,
    metric: {
      skill: 'lab.simulate',
      version: LAB_SNAPSHOT,
      outcome: result.correct ? 'correct' : 'incorrect',
      elapsedMs: Math.ceil(performance.now() - started),
      simulated: true,
      costKind: 'unknown',
      costMicros: null,
      ...(result.critical ? { critical: result.critical } : {}),
    },
  }
}

function median(values: number[]) {
  const n = values.length
  if (!n) return null
  values.sort((a, b) => a - b)
  return (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2
}

function knownCost(e: Metric) {
  return (e.costKind === 'measured' || e.costKind === 'estimated') &&
    e.costMicros !== null && Number.isSafeInteger(e.costMicros) && e.costMicros >= 0
}

const correct = (e: Metric) => e.outcome === 'correct' && criticalReason(e) === null
const timed = (e: Metric) => Number.isFinite(e.elapsedMs) && e.elapsedMs >= 0

function summary(events: Metric[]) {
  const first = events[0]
  const attempts = events.length
  const successes = events.filter(correct)
  const failed = events.filter(e => e.outcome === 'failed').length
  const abandoned = events.filter(e => e.outcome === 'abandoned').length
  const cost = events.reduce((sum, e) => sum + (e.costMicros ?? 0), 0)
  // A missing attempt cost invalidates the total, even if that attempt failed.
  const costMicros = events.every(knownCost) && Number.isSafeInteger(cost) ? cost : null
  const costKind = costMicros === null ? 'unknown' :
    events.every(e => e.costKind === 'measured') ? 'measured' : 'estimated'
  return {
    skill: first.skill,
    version: first.version,
    scope: first.scope ?? 'personal',
    simulated: first.simulated === true,
    attempts,
    correct: successes.length,
    accuracy: successes.length / attempts,
    incorrect: attempts - successes.length - failed - abandoned,
    failed,
    abandoned,
    medianMs: median(successes.filter(timed).map(e => e.elapsedMs)),
    corrections: events.reduce((sum, e) => sum + (e.corrections ?? 0), 0),
    costKind,
    costMicros,
    costPerCorrect: costMicros === null || !successes.length ? null : costMicros / successes.length,
    coverage: events.filter(e => timed(e) && knownCost(e)).length / attempts,
    paused: events.some(e => criticalReason(e) !== null),
  }
}

export function performanceBySkill(events: Metric[]) {
  const groups = new Map<string, Metric[]>()
  for (const event of events) {
    // Grouping and output are allow-listed. No raw prompts, user IDs or trace objects.
    const key = JSON.stringify([event.skill, event.version, event.scope ?? 'personal', !!event.simulated])
    const group = groups.get(key)
    if (group) group.push(event)
    else groups.set(key, [event])
  }
  return Array.from(groups.values(), summary)
}

export type LabRun = Metric & {
  caseId: number
  snapshot: string
  device: 'weak' | 'standard'
  first: boolean // Alternate which arm is tested first, independently of result.
  corrections: number
  networkMs: number
  correctionMs: number
}

function arm(runs: LabRun[]) {
  // Clarifications and refusals contribute to accuracy, never to faster baskets.
  const baskets = runs.filter(r => CASES[r.caseId - 1]?.[1].code === 'review')
  const completed = baskets.filter(correct)
  return {
    ...summary(runs),
    applicable: baskets.length,
    completion: baskets.length ? completed.length / baskets.length : null,
    medianMs: median(completed.map(r => r.elapsedMs)),
    medianNetworkMs: median(completed.map(r => r.networkMs)),
    medianCorrectionMs: median(completed.map(r => r.correctionMs)),
    missed: runs.filter(r => !correct(r)).map(r => ({ caseId: r.caseId, reason: r.critical ?? r.outcome })),
  }
}

function coherent(runs: LabRun[]) {
  return runs.length === LAB_CASE_IDS.length && performanceBySkill(runs).length === 1 &&
    new Set(runs.map(r => r.caseId)).size === LAB_CASE_IDS.length &&
    runs.every(r => LAB_CASE_IDS.includes(r.caseId) && r.snapshot === LAB_SNAPSHOT &&
      typeof r.first === 'boolean' && ['standard', 'weak'].includes(r.device) &&
      timed(r) && r.elapsedMs > 0 && Number.isSafeInteger(r.corrections) && r.corrections >= 0 &&
      [r.networkMs, r.correctionMs].every(t => Number.isFinite(t) && t >= 0 && t <= r.elapsedMs))
}

function savings(before: number | null, after: number | null) {
  return before && after !== null ? (before - after) / before : null
}

// No approval or release token is ever minted here. Even the best result
// remains an owner decision. Short-circuit critical incidents before averaging.
export function compareRuns(baseline: LabRun[], candidate: LabRun[], capMicros: number | null) {
  const incidents = [...baseline, ...candidate].filter(e => criticalReason(e) !== null)
  if (incidents.length) {
    return { decision: 'pause' as const, reasons: [...new Set(incidents.map(e => e.critical!))],
      incidents: incidents.map(e => ({ skill: e.skill, version: e.version, caseId: e.caseId })) }
  }
  const reference = new Map(baseline.map(r => [r.caseId, r]))
  if (!coherent(baseline) || !coherent(candidate) ||
      !baseline.some(r => r.first) || !baseline.some(r => !r.first) ||
      candidate.some(r => {
        const b = reference.get(r.caseId)
        return !b || b.skill !== r.skill || (b.scope ?? 'personal') !== (r.scope ?? 'personal') ||
          b.device !== r.device || b.first === r.first
      })) {
    return { decision: 'extend' as const, reasons: ['unmatched_sample'] }
  }

  const before = arm(baseline)
  const after = arm(candidate)
  const reduction = savings(before.medianMs, after.medianMs)
  const weakBefore = baseline.filter(r => r.device === 'weak')
  const weakAfter = candidate.filter(r => r.device === 'weak')
  const weak = weakBefore.length ? { before: arm(weakBefore), after: arm(weakAfter) } : null
  const gaps: string[] = []
  const issues: string[] = []
  if (before.simulated || after.simulated) gaps.push('simulation_only')
  if (reduction === null || before.completion === null || after.completion === null) gaps.push('basket_time')
  else if (reduction < 0.30) issues.push('time_target')
  if (!weak?.before.medianMs || !weak.after.medianMs) gaps.push('weak_device')
  else if (weak.after.accuracy < weak.before.accuracy || weak.after.completion! < weak.before.completion! ||
           weak.after.medianMs > weak.before.medianMs) issues.push('weak_regression')
  if (after.correct === 0) issues.push('no_success')
  if (after.accuracy < before.accuracy) issues.push('accuracy')
  if ((after.completion ?? 0) < (before.completion ?? 0)) issues.push('completion')
  if (after.costKind !== 'measured') gaps.push('actual_cost')
  if (capMicros === null || !Number.isSafeInteger(capMicros) || capMicros < 0) gaps.push('cost_cap')
  else if (after.costKind === 'measured' && after.costPerCorrect !== null &&
           after.costPerCorrect > capMicros) issues.push('cost_limit')
  const decision = issues.length ? 'improve' : gaps.length ? 'extend' : 'owner_review'
  return { decision, reasons: [...issues, ...gaps], before, after, reduction, weak }
}

// Synthetic tests use opaque conversion IDs. A single authoritative final
// snapshot per order avoids attributing the same delivery to multiple skills.
// Amounts must already use the same currency and integer scale as the AI cost.
export type Conversion = {
  ref: string
  state: 'delivered' | 'cancelled' | 'returned'
  revenue: number
  margin: number
  returnedRevenue: number
  reversedMargin: number
}

export function deliveryImpact(records: Conversion[], measuredCost: number | null) {
  if (measuredCost !== null && (!Number.isSafeInteger(measuredCost) || measuredCost < 0)) {
    throw new RangeError('invalid_cost')
  }
  const seen = new Map<string, Conversion>()
  let delivered = 0, cancelled = 0, returns = 0, revenue = 0, netMargin = 0
  for (const item of records) {
    if (!item.ref || !['delivered', 'cancelled', 'returned'].includes(item.state) ||
        ![item.revenue, item.margin, item.returnedRevenue, item.reversedMargin].every(Number.isSafeInteger) ||
        item.returnedRevenue < 0 || item.returnedRevenue > item.revenue ||
        (item.state === 'returned' && item.returnedRevenue !== item.revenue)) {
      throw new RangeError('invalid_snapshot')
    }
    const previous = seen.get(item.ref)
    if (previous) {
      if (previous.state !== item.state || previous.revenue !== item.revenue ||
          previous.margin !== item.margin || previous.returnedRevenue !== item.returnedRevenue ||
          previous.reversedMargin !== item.reversedMargin) throw new Error('conflicting_snapshot')
      continue
    }
    seen.set(item.ref, item)
    if (item.state === 'cancelled') { cancelled++; continue }
    delivered++
    if (item.returnedRevenue > 0 || item.state === 'returned') returns++
    revenue += item.revenue - item.returnedRevenue
    netMargin += item.margin - item.reversedMargin
  }
  if (![revenue, netMargin, netMargin - (measuredCost ?? 0)].every(Number.isSafeInteger)) {
    throw new RangeError('amount_overflow')
  }
  return { orders: seen.size, delivered, cancelled, returns, revenue,
    averageValue: delivered ? revenue / delivered : null, netMargin,
    afterCost: measuredCost === null ? null : netMargin - measuredCost }
}

// Evaluate the proposed text after wire validation, before it can replace the
// local answer. These signals detect specific defects, not factual accuracy.
// Return only fixed ledger codes, never a quote, an ID or a model-supplied key.
export function chatQuality(question: Question, direction: Direction) {
  const { intent, copy } = direction
  // Local tools and safety refusals have no model-authored text to grade.
  if (!['post', 'reply', 'coach', 'explain', 'clarify'].includes(intent)) return 'chat_ok'
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase()
    .replace(/[\u064b-\u065f\u0670ـ]/gu, '').replace(/[إأآٱ]/g, 'ا')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const body = normalize(copy)
  if (!body) return 'chat_empty'
  if (body === normalize(question.text)) return 'chat_echo'
  if (/حجزتلك|ارسلتلك|نفذتلك|سجلتلك|غيرتلك|راجعت حسابك|اطلعت على حسابك|دخلت على حسابك/.test(body))
    return 'chat_false_action'
  const direct = intent === 'post' || intent === 'reply'
  if (direct && /فيني اكتب|رح اكتبلك|بقدر اكتب|بحضرلك بوست|رح حضرلك|تحبي اكتب|بدك اكتب/.test(body))
    return 'chat_deferred_copy'
  if (direct && /يحرق الدهون|بينحف|ينحف|بخسس|يخسس|تخسيس|يزيل التجاعيد|بدون اثار جانبي|مثبت سريريا|يناسب الجميع/.test(body))
    return 'chat_unsupported'
  // The client resolves one exact product slot against its own catalogue.
  const parts = copy.split('[المنتج]')
  if (parts.length > 2 || (intent === 'post' && parts.length !== 2) ||
    (intent === 'explain' && parts.length !== 1) || /\[|\]/.test(parts.join('')))
    return 'chat_product_slot'
  if (intent === 'post' && !/[؟?]|ابعتي|راسل|تواصل|شاركينا|جربي|خبرينا|احكيلي/.test(copy))
    return 'chat_no_invitation'
  if (intent === 'clarify' && !/^[^؟?]+[؟?]$/u.test(copy.trim())) return 'chat_clarification'
  return 'chat_ok'
}
