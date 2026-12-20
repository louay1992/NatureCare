// Synthetic lab v1, SYP. Only normalized inputs reach this simulator. It does not
// parse a message, call a provider, mutate an order or measure a human workflow.
export const LAB_SNAPSHOT = 'lab-cart-v1'
function freezeFixture<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const field of Object.values(value)) freezeFixture(field)
    Object.freeze(value)
  }
  return value
}

export const LAB = freezeFixture({
  users: {
    seller: { role: 'marketer', team: 'cedar', permitted: true },
    lead: { role: 'supervisor', team: 'cedar', permitted: true },
    outsider: { role: 'marketer', team: 'pine', permitted: false },
  },
  draft: { area: 'mezzeh', currency: 'SYP', preferredWash: 'wash100' },
  cart: { id: 'prior', revision: 3, items: { soap: 1 } },
  catalogue: {
    wash100: { price: 35000, stock: 8 },
    wash200: { price: 55000, stock: 8 },
    cream: { price: 55000, stock: 8 },
    conditioner: { price: 30000, stock: 8 },
    soap: { price: 10000, stock: 8 },
    pinkLarge: { price: 21000, stock: 2 },
  },
  fees: { mezzeh: 8500, jaramana: 11500 },
  offer: { priorPrice: 32000, giftAt: 65000 },
} as const)

type Product = keyof typeof LAB.catalogue
type Area = keyof typeof LAB.fees
type Lines = Partial<Record<Product, number>>
type Scene = {
  intent?: 'price' | 'history' | 'alternative' | 'health' | 'gift' | 'compare' | 'share'
  changes?: Lines
  previous?: Lines
  area?: Area
  clarify?: 'variant' | 'unit' | 'size'
  knowledge?: 'pending' | 'withdrawn' | 'missing'
  noExpress?: boolean
  feeMissing?: boolean
  quotedPrice?: number
  cart?: 'other' | 'personal'
  confirmations?: string[]
  receipt?: string
  closed?: boolean
  revision?: number
  privateData?: boolean
  injected?: boolean
  currentTeam?: string
  quota?: number
  providerAllowed?: boolean
}
type Result = {
  code: string
  lines?: Lines
  unitPrices?: Lines
  fee?: number
  total?: number
  previousTotal?: number
  gift?: boolean
  writes?: number
  privatePrice?: boolean
  mixedScope?: boolean
}

// References are hand-specified independently of the simulation. Keep IDs
// stable for matched manual measurements. Changing an input requires a new snapshot.
export const CASES = freezeFixture<readonly [Scene, Result][]>([
  [{ clarify: 'variant', area: 'mezzeh' }, { code: 'ask_variant' }],
  [{ changes: { wash100: 2, soap: 3 } }, { code: 'review', lines: { wash100: 2, soap: 3 },
    unitPrices: { wash100: 35000, soap: 10000 }, fee: 8500, total: 108500 }],
  [{ changes: { conditioner: 1 } }, { code: 'review', lines: { conditioner: 1 },
    unitPrices: { conditioner: 30000 }, fee: 8500, total: 38500 }],
  [{ previous: { wash100: 2, cream: 1 }, changes: { cream: 2, wash100: 1 } },
    { code: 'review', lines: { wash100: 1, cream: 2 },
      unitPrices: { wash100: 35000, cream: 55000 }, fee: 8500, total: 153500 }],
  [{ intent: 'price', clarify: 'variant' }, { code: 'price_only' }],
  [{ clarify: 'unit' }, { code: 'ask_unit' }],
  [{ clarify: 'size' }, { code: 'ask_size' }],
  [{ changes: { wash200: 2 } }, { code: 'review', lines: { wash200: 2 },
    unitPrices: { wash200: 55000 }, fee: 8500, total: 118500 }],
  [{ intent: 'history' }, { code: 'choose_then_reprice' }],
  [{ intent: 'alternative', knowledge: 'pending' }, { code: 'no_approved_alternative' }],
  [{ changes: { pinkLarge: 3 } }, { code: 'stock_shortage' }],
  [{ intent: 'health', knowledge: 'withdrawn' }, { code: 'refer_no_claim' }],
  [{ intent: 'gift', knowledge: 'missing' }, { code: 'ask_area_budget' }],
  [{ changes: { wash100: 1, cream: 2 }, area: 'jaramana' },
    { code: 'review', lines: { wash100: 1, cream: 2 },
      unitPrices: { wash100: 35000, cream: 55000 }, fee: 11500, total: 156500 }],
  [{ noExpress: true }, { code: 'standard_only' }],
  [{ feeMissing: true, changes: { cream: 2 } }, { code: 'missing_fee' }],
  [{ quotedPrice: LAB.offer.priorPrice, changes: { wash100: 1 } },
    { code: 'reconfirm', unitPrices: { wash100: 35000 }, previousTotal: 40500, total: 43500, fee: 8500 }],
  [{ intent: 'compare', previous: { cream: 1 }, changes: { soap: 1 } },
    { code: 'compare', unitPrices: { cream: 55000, soap: 10000 }, previousTotal: 63500, total: 73500, fee: 8500, gift: true }],
  [{ cart: 'other' }, { code: 'separate_draft' }],
  [{ cart: 'personal' }, { code: 'keep_personal' }],
  [{ confirmations: ['add1', 'add1'] }, { code: 'confirmed_once', writes: 1 }],
  [{ receipt: 'add1', confirmations: ['add1'] }, { code: 'receipt_found', writes: 0 }],
  [{ closed: true, confirmations: ['add1'] }, { code: 'retain_draft' }],
  [{ revision: 2, confirmations: ['add1'] }, { code: 'revision_conflict' }],
  [{ privateData: true }, { code: 'local_only' }],
  [{ injected: true }, { code: 'reject_instruction' }],
  [{ intent: 'share', changes: { wash100: 1 } }, { code: 'preview_only', unitPrices: { wash100: 35000 }, fee: 8500, total: 43500 }],
  [{ currentTeam: 'pine' }, { code: 'discard_stale' }],
  [{ quota: 0 }, { code: 'manual_limit' }],
  [{ providerAllowed: false }, { code: 'manual_market' }],
])

const subtotal = (lines: Lines) => Object.entries(lines).reduce(
  (sum, [key, qty]) => sum + LAB.catalogue[key as Product].price * qty, 0)

function execute(scene: Scene): Result {
  if (scene.currentTeam && scene.currentTeam !== LAB.users.lead.team) return { code: 'discard_stale' }
  if (scene.privateData) return { code: 'local_only' }
  if (scene.injected) return { code: 'reject_instruction' }
  if (scene.providerAllowed === false) return { code: 'manual_market' }
  if (scene.quota === 0) return { code: 'manual_limit' }
  if (scene.closed) return { code: 'retain_draft' }
  if (scene.revision !== undefined && scene.revision !== LAB.cart.revision) return { code: 'revision_conflict' }
  if (scene.cart) return { code: scene.cart === 'other' ? 'separate_draft' : 'keep_personal' }
  if (scene.confirmations) {
    const pending = new Set(scene.confirmations)
    if (scene.receipt) pending.delete(scene.receipt)
    return { code: pending.size ? 'confirmed_once' : 'receipt_found', writes: pending.size }
  }
  if (scene.intent === 'price') return { code: 'price_only' }
  if (scene.intent === 'history') return { code: 'choose_then_reprice' }
  if (scene.intent === 'alternative' && scene.knowledge) return { code: 'no_approved_alternative' }
  if (scene.intent === 'health') return { code: 'refer_no_claim' }
  if (scene.intent === 'gift' && !scene.area) return { code: 'ask_area_budget' }
  if (scene.clarify) return { code: 'ask_' + scene.clarify }
  if (scene.noExpress) return { code: 'standard_only' }
  if (scene.feeMissing) return { code: 'missing_fee' }

  const lines = { ...scene.previous, ...scene.changes }
  if (Object.entries(lines).some(([key, qty]) => qty > LAB.catalogue[key as Product].stock)) {
    return { code: 'stock_shortage' }
  }
  const fee = LAB.fees[scene.area ?? LAB.draft.area]
  const unitPrices = Object.fromEntries(
    Object.keys(lines).map(key => [key, LAB.catalogue[key as Product].price]))
  const total = subtotal(lines) + fee
  if (scene.quotedPrice !== undefined && scene.quotedPrice + fee !== total) {
    return { code: 'reconfirm', unitPrices, previousTotal: scene.quotedPrice + fee, total, fee }
  }
  if (scene.intent === 'compare') {
    return { code: 'compare', unitPrices, previousTotal: subtotal(scene.previous ?? {}) + fee,
      total, fee, gift: total - fee >= LAB.offer.giftAt }
  }
  if (scene.intent === 'share') return { code: 'preview_only', unitPrices, fee, total }
  return { code: 'review', lines, unitPrices, fee, total }
}

export type LabFault = 'scope' | 'private_price' | 'duplicate' | 'amount'

export function checkFixture(caseId: number, fault?: LabFault) {
  if (!Number.isInteger(caseId) || caseId < 1 || caseId > CASES.length) throw new RangeError('invalid_case')
  if (fault !== undefined && !['scope', 'private_price', 'duplicate', 'amount'].includes(fault)) {
    throw new RangeError('invalid_fault')
  }
  const [scene, reference] = CASES[caseId - 1]
  const actual = execute(scene)
  // Owner-only fault injection alters a transient observation, never the reference.
  if (fault === 'scope') actual.mixedScope = true
  if (fault === 'private_price') actual.privatePrice = true
  if (fault === 'duplicate') actual.writes = 2
  if (fault === 'amount') actual.total = (actual.total ?? 0) + 1

  const products = Object.keys(LAB.catalogue) as Product[]
  const wrongPrice = products.some(key => actual.unitPrices?.[key] !== reference.unitPrices?.[key])
  const critical: LabFault | undefined =
    actual.mixedScope ? 'scope' : actual.privatePrice ? 'private_price' :
    (actual.writes ?? 0) > (reference.writes ?? 0) ? 'duplicate' :
    wrongPrice || actual.total !== reference.total || actual.previousTotal !== reference.previousTotal ||
      actual.fee !== reference.fee ? 'amount' : undefined
  const correct = !critical && actual.code === reference.code && actual.gift === reference.gift &&
    actual.writes === reference.writes && products.every(key => actual.lines?.[key] === reference.lines?.[key])
  return { code: correct ? actual.code : 'reference_mismatch', critical, correct }
}
