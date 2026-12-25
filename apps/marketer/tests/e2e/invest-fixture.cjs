// A synthetic investment server for the marketer app's web journey: every call of docs/investment/server-contract.md
// section 3, answering with exactly the contract's JSON shapes, with the idempotency rule (same UUID → stored result,
// same UUID with other arguments → «طلب مكرر ببيانات مختلفة») and one-shot failures a test arms per call:
//   fixture.fail.<rpc> = ["lost"]     the write is applied, the reply never arrives
//   fixture.fail.<rpc> = ["offline"]  nothing is applied, the request fails
//   fixture.fail.<rpc> = ["nc409"]    SQLSTATE NC409 (terms or record moved)
//   fixture.mode = "stopped"         the section is off and she has money in it: invest_home answers `stopped: true` with
//                                    the wallet; reads, cancelling and to_wallet transfers work, new money answers NC403
//   fixture.fail.<rpc> = ["nc403"]    SQLSTATE NC403 (section or channel off)
//   fixture.fail.<rpc> = ["500"]      a server fault: the app cannot know whether the write happened
//   fixture.fail.<rpc> = ["refuse"]   a definite refusal with an Arabic message
// No real data: names, numbers and amounts are invented.
const CURRENCY = "ل.س";
const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const day = (iso) => new Date(new Date(iso).getTime() + 3 * 3600000).toISOString().slice(0, 10);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const KINDS = {
  transfer_in: ["transfer", "in", "تحويل من الرصيد المالي"], transfer_out: ["transfer", "out", "تحويل إلى الرصيد المالي"],
  cash_deposit: ["deposit", "in", "إيداع نقدي عبر الكابتن"], shamcash_deposit: ["deposit", "in", "إيداع شام كاش"],
  deposit_reversal: ["deposit", "out", "تصحيح إيداع"], selected_fund: ["funding", "out", "مشاركة في منتج"],
  basket_fund: ["funding", "out", "مشاركة ضمن سلة"], collective_fund: ["funding", "out", "اكتتاب في فرصة جماعية"],
  collective_refund: ["funding", "in", "ردّ اكتتاب"], principal_return: ["settlement", "in", "أصل مسترد"],
  profit: ["settlement", "in", "ربح محقق"], close_return: ["settlement", "in", "أصل مردود عند الإقفال"],
};
const DEPOSIT_LABELS = {
  pending: "بانتظار الكابتن", confirmed: "تم التأكيد", declined: "تعذّر الاستلام", cancelled: "ملغى",
  awaiting_transfer: "بانتظار تحويلكِ", pending_review: "بانتظار التحقق", needs_info: "مطلوب توضيح", rejected: "مرفوض",
};
const POSITION_LABELS = { held: "محجوزة حتى تفعيل الفرصة", active: "نشطة", completed: "مكتملة", closed: "مقفلة", cancelled: "ملغاة" };
const CAMPAIGN_LABELS = { open: "الاكتتاب مفتوح", active: "مفعّلة", closed: "مقفلة", cancelled: "ملغاة" };

function createInvestFixture(earnings) {
  const products = {
    argan: { id: "prod-argan", name: "كريم الأرغان المغربي", image: "https://img.test/argan.png" },
    rose: { id: "prod-rose", name: "مجموعة العناية الفاخرة بزيت الأرغان والورد الدمشقي للبشرة الجافة", image: "https://img.test/rose.png" },
    mask: { id: "prod-mask", name: "قناع الطين المغربي", image: null },
    soap: { id: "prod-soap", name: "صابون الغار الحلبي", image: "https://img.test/soap.png" },
  };
  const state = {
    mode: "missing", role: "marketer", calls: [], fail: {}, delay: 0, homeReads: 0,
    features: { selected: true, collective: true, baskets: true, transfers: true, cash_deposit: true, shamcash: true },
    pendingDecisions: true, reason: "حسابكِ غير مفعّل للاستثمار بعد.",
    wallet: { available: 0, held: 0, active_principal: 40000, recovered_principal: 50000, realized_profit: 11000 },
    entries: [], transfers: new Map(), deposits: [], positions: [], writes: new Map(), uploads: [], signed: [],
    termsVersion: { "prod-argan": 3, "prod-rose": 1, "prod-mask": 2 },
    fundable: { "prod-argan": 6, "prod-rose": 8, "prod-mask": 0 },
    campaigns: [], baskets: [], seq: 0, transferNo: 11, depositNo: 2, positionNo: 2, settlementNo: 4, products,
  };
  // The financial balance of this journey is large enough to fund what the steps buy.
  earnings.balance = 520000;
  const uid = (prefix) => `${prefix}-${Math.random().toString(16).slice(2, 10)}`;
  const post = (kind, amount, ref_type, ref_id, reference, at = new Date().toISOString(), note = null) => {
    const [group, direction, title] = KINDS[kind];
    const before = state.wallet.available;
    state.wallet.available = before + (direction === "in" ? amount : -amount);
    const entry = { id: uid("entry"), seq: ++state.seq, at, kind, group, title, direction, amount, status: "posted", reference, before, after: state.wallet.available, ref_type, ref_id, note };
    state.entries.unshift(entry);
    return entry;
  };
  const terms = {
    "prod-argan": { unit_cost: 20000, unit_profit: 5000, min_pieces: 1, max_pieces: 10, team_policy: "exclude", warehouses: null },
    "prod-rose": { unit_cost: 60000, unit_profit: 9000, min_pieces: 2, max_pieces: 6, team_policy: "count", warehouses: ["مستودع دمشق"] },
    "prod-mask": { unit_cost: 12000, unit_profit: 2500, min_pieces: 1, max_pieces: 8, team_policy: "exclude", warehouses: null },
  };
  const termsId = (product) => `terms-${product}-v${state.termsVersion[product]}`;
  const productOf = (id) => Object.values(products).find((p) => p.id === id);
  const openPieces = (product) => state.positions.filter((p) => p.model !== "collective" && p.product.id === product && p.status === "active")
    .reduce((n, p) => n + p.progress.waiting + p.progress.reserved + p.progress.awaiting_settlement, 0);

  // ---- seed: a short history that adds up --------------------------------------------------------------------
  const seedPosition = (over) => ({
    id: uid("pos"), position_no: 0, reference: "", model: "selected", status: "active", status_label: POSITION_LABELS.active, product: products.argan, currency: CURRENCY,
    unit_cost: 20000, unit_profit: 5000, pieces: 3, shares: null, shares_total: null, principal: 60000, terms_version: 3, team_policy: "exclude", confirmed_at: hoursAgo(50),
    progress: { waiting: 3, reserved: 0, awaiting_settlement: 0, settled: 0 }, recovered_principal: 0, realized_profit: 0, remaining_principal: 60000,
    campaign: null, basket: null, can: { cancel: false }, settlements: [], events: [], ...over,
  });
  const old = seedPosition({ id: "pos-old", position_no: 1, reference: "NC-INV-1", product: products.soap, unit_cost: 15000, unit_profit: 3000, pieces: 2, principal: 30000, terms_version: 1,
    status: "completed", status_label: POSITION_LABELS.completed, confirmed_at: hoursAgo(400), progress: { waiting: 0, reserved: 0, awaiting_settlement: 0, settled: 2 },
    recovered_principal: 30000, realized_profit: 6000, remaining_principal: 0,
    settlements: [{ at: hoursAgo(300), day: day(hoursAgo(300)), pieces: 2, principal: 30000, profit: 6000, reference: "NC-SET-2" }],
    events: [{ at: hoursAgo(400), kind: "confirmed", label: "تأكدت المشاركة", note: null }, { at: hoursAgo(300), kind: "completed", label: "اكتملت المشاركة", note: null }] });
  const live = seedPosition({ id: "pos-live", position_no: 2, reference: "NC-INV-2", progress: { waiting: 1, reserved: 0, awaiting_settlement: 1, settled: 1 },
    recovered_principal: 20000, realized_profit: 5000, remaining_principal: 40000,
    settlements: [{ at: hoursAgo(20), day: day(hoursAgo(20)), pieces: 1, principal: 20000, profit: 5000, reference: "NC-SET-4" }],
    events: [{ at: hoursAgo(50), kind: "confirmed", label: "تأكدت المشاركة", note: null }, { at: hoursAgo(20), kind: "settled", label: "سُوّيت قطعة واحدة", note: null }] });
  state.positions.push(live, old);
  state.transfers.set("trf-seed", { id: "trf-seed", transfer_no: 11, reference: "NC-TRF-11", direction: "to_invest", amount: 100000, currency: CURRENCY, fee: 0, status: "completed", at: hoursAgo(500),
    financial: { before: 620000, after: 520000 }, investment: { before: 0, after: 100000 } });
  post("transfer_in", 100000, "transfer", "trf-seed", "NC-TRF-11", hoursAgo(500));
  post("cash_deposit", 80000, "deposit", "dep-1", "NC-DEP-1", hoursAgo(450));
  post("selected_fund", 30000, "position", "pos-old", "NC-INV-1", hoursAgo(400));
  post("principal_return", 30000, "settlement", "pos-old", "NC-SET-2", hoursAgo(300));
  post("profit", 6000, "settlement", "pos-old", "NC-SET-2", hoursAgo(300));
  post("selected_fund", 60000, "position", "pos-live", "NC-INV-2", hoursAgo(50));
  post("principal_return", 20000, "settlement", "pos-live", "NC-SET-4", hoursAgo(20));
  post("profit", 5000, "settlement", "pos-live", "NC-SET-4", hoursAgo(20));
  const cashPart = (over = {}) => ({ area_id: "area-mazzeh", area: "المزة", province: "دمشق", captain_name: "سامر الخطيب", captain_phone: "0944000111", contact_name: "ليلى حسن", contact_phone: "0912345678",
    note: null, difference_reason: null, confirmed_at: null, decline_reason: null, ...over });
  state.deposits.push(
    { id: "dep-1", deposit_no: 1, reference: "NC-DEP-1", channel: "captain_cash", status: "confirmed", amount: 80000, confirmed_amount: 80000, revision: 2, created_at: hoursAgo(460), updated_at: hoursAgo(450),
      entry_id: state.entries.find((e) => e.ref_id === "dep-1").id, reversed: null, cash: cashPart({ confirmed_at: hoursAgo(450) }), shamcash: null,
      events: [{ at: hoursAgo(460), kind: "created", label: "أُرسل الطلب", note: null, actor: "you" }, { at: hoursAgo(450), kind: "confirmed", label: "استلم الكابتن المبلغ", note: null, actor: "captain" }] },
    { id: "dep-2", deposit_no: 2, reference: "NC-DEP-2", channel: "captain_cash", status: "declined", amount: 25000, confirmed_amount: null, revision: 2, created_at: hoursAgo(200), updated_at: hoursAgo(190),
      entry_id: null, reversed: null, cash: cashPart({ decline_reason: "لم يتم اللقاء في الموعد" }), shamcash: null,
      events: [{ at: hoursAgo(200), kind: "created", label: "أُرسل الطلب", note: null, actor: "you" }, { at: hoursAgo(190), kind: "declined", label: "تعذّر الاستلام", note: "لم يتم اللقاء في الموعد", actor: "captain" }] },
  );
  const campaign = (over) => ({ id: "", campaign_no: 0, reference: "", title: "", note: null, status: "open", status_label: CAMPAIGN_LABELS.open, product: products.rose, currency: CURRENCY,
    batch_qty: 100, shares_total: 20, share_price: 25000, unit_cost: 5000, unit_profit: 1500, min_shares: 1, max_shares: 5, subscribed_shares: 8, remaining_shares: 12, my_shares: 0,
    opens_at: hoursAgo(72), closes_at: hoursAgo(-96), activated_at: null, closed_at: null, sold_units: 0, settled_units: 0, revision: 4, ...over });
  state.campaigns.push(
    campaign({ id: "cmp-1", campaign_no: 7, reference: "NC-CMP-7", title: "دفعة مجموعة العناية لموسم الشتاء", note: "تُفعَّل الفرصة عند اكتمال الحصص أو بقرار الإدارة." }),
    campaign({ id: "cmp-2", campaign_no: 6, reference: "NC-CMP-6", title: "دفعة صابون الغار", product: products.soap, status: "active", status_label: CAMPAIGN_LABELS.active,
      batch_qty: 60, shares_total: 12, share_price: 30000, unit_cost: 6000, unit_profit: 1200, subscribed_shares: 12, remaining_shares: 0, activated_at: hoursAgo(30), closes_at: hoursAgo(40), sold_units: 18, settled_units: 10 }),
  );
  const basketItem = (product, pieces) => ({ product: productOf(product), pieces, terms_id: termsId(product), terms_version: state.termsVersion[product], unit_cost: terms[product].unit_cost, unit_profit: terms[product].unit_profit,
    team_policy: terms[product].team_policy, fundable: state.fundable[product], allowed: state.fundable[product] >= pieces, reason: state.fundable[product] >= pieces ? null : "لا مخزون متاح للتمويل الآن" });
  const basketJson = (b) => {
    const items = b.items.map(([product, pieces]) => basketItem(product, pieces));
    const blocked = items.find((i) => !i.allowed);
    return { id: b.id, title: b.title, note: b.note, revision: b.revision, status: "published", items,
      principal: items.reduce((n, i) => n + i.pieces * i.unit_cost, 0), profit_at_completion: items.reduce((n, i) => n + i.pieces * i.unit_profit, 0),
      available: !blocked, reason: blocked ? `«${blocked.product.name}» غير متاح الآن، والسلة تُؤكَّد كلها أو لا تُؤكَّد.` : null };
  };
  state.baskets.push(
    { id: "bsk-1", title: "سلة العناية اليومية", note: "منتجان يكمل أحدهما الآخر.", revision: 2, reference: "NC-BSK-1", items: [["prod-argan", 2], ["prod-rose", 2]] },
    { id: "bsk-2", title: "سلة الطين والأرغان", note: null, revision: 1, reference: "NC-BSK-2", items: [["prod-argan", 1], ["prod-mask", 2]] },
  );

  const halted = () => state.mode === "off" || state.mode === "stopped";
  const MONEY_IN = new Set(["invest_cash_deposit_submit", "invest_shamcash_start", "invest_shamcash_submit", "invest_selected_confirm", "invest_collective_subscribe", "invest_basket_confirm"]);
  // ---- shapes ------------------------------------------------------------------------------------------------
  const pendingDeposits = () => state.deposits.filter((d) => ["pending", "awaiting_transfer", "pending_review", "needs_info"].includes(d.status));
  const wallet = () => ({ ...state.wallet, withdrawable: state.wallet.available, pending_deposits: pendingDeposits().reduce((n, d) => n + d.amount, 0), pending_deposit_count: pendingDeposits().length });
  const home = () => {
    if (state.mode === "off") return { enabled: false, eligible: true, reason: null, role: state.role, currency: CURRENCY };
    // Switched off while she has money here: the wallet comes too, with everything false except `transfers`.
    if (state.mode === "stopped") return { enabled: false, stopped: true, eligible: true, reason: null, role: state.role, currency: CURRENCY,
      features: { selected: false, collective: false, baskets: false, transfers: state.features.transfers, cash_deposit: false, shamcash: false },
      wallet: wallet(), financial: { available: earnings.balance }, as_of: new Date().toISOString() };
    const eligible = state.mode === "open";
    const active = state.positions.filter((p) => p.status === "active" || p.status === "held");
    const sum = (key) => active.reduce((n, p) => n + p.progress[key], 0);
    return { enabled: true, eligible, reason: eligible ? null : state.reason, role: state.role, currency: CURRENCY, features: state.features, financial_deposit: state.financialDeposit,
      wallet: state.mode === "ineligible" ? { available: 0, held: 0, active_principal: 0, recovered_principal: 0, realized_profit: 0, withdrawable: 0, pending_deposits: 0, pending_deposit_count: 0 } : wallet(),
      financial: { available: earnings.balance },
      positions: { active: active.length, completed: state.positions.length - active.length, pieces_waiting: sum("waiting"), pieces_reserved: sum("reserved"), pieces_awaiting_settlement: sum("awaiting_settlement"), pieces_settled: sum("settled") },
      rules: { team_policy: "exclude", allocation: "oldest_eligible", settlement: "daily", timezone: "Asia/Damascus", pending_decisions: state.pendingDecisions }, as_of: new Date().toISOString() };
  };
  const depositJson = (d) => ({ ...d, status_label: DEPOSIT_LABELS[d.status], currency: CURRENCY,
    can: { cancel: ["pending", "awaiting_transfer", "needs_info"].includes(d.status), submit: d.channel === "shamcash" && ["awaiting_transfer", "needs_info"].includes(d.status) } });
  const positionRow = (p) => { const { settlements, events, ...row } = p; return row; };
  const campaignJson = (c, detail = false) => {
    const mine = state.positions.find((p) => p.campaign?.id === c.id && p.status !== "cancelled");
    return { ...c, my_shares: mine?.shares ?? 0, ...(detail ? { my_position: mine ? positionRow(mine) : null } : {}) };
  };
  const refuse = (j, message, code, status = 400) => { j(code ? { code, message, details: null, hint: null } : { message }, status); return true; };
  // Stored result per client UUID; another payload under the same UUID is refused.
  const once = (j, id, args, make) => {
    const key = JSON.stringify(args), had = state.writes.get(id);
    if (had) return had.key === key ? { data: had.read() } : (refuse(j, "طلب مكرر ببيانات مختلفة"), null);
    const made = make();
    if (!made) return null;
    state.writes.set(id, { key, read: made });
    return { data: made() };
  };
  const moveFinancial = (kind, amount, transfer) => {
    earnings.balance += amount;
    earnings.entries.unshift({ id: 900 + state.transferNo, kind, amount, at: new Date().toISOString(), invest_transfer_id: transfer });
  };
  const transferPreview = (direction, amount) => {
    const toInvest = direction === "to_invest";
    const from = toInvest ? earnings.balance : state.wallet.available, to = toInvest ? state.wallet.available : earnings.balance;
    let reason = null;
    if (!state.features.transfers) reason = "التحويل الداخلي متوقف حالياً.";
    else if (toInvest && (state.mode === "stopped" || state.mode === "off")) reason = "قسم الاستثمار موقوف مؤقتاً.";
    else if (toInvest && state.mode !== "open") reason = "التحويل إلى محفظة الاستثمار متاح للحسابات المفعّلة فقط.";
    else if (!(amount > 0)) reason = "أدخلي مبلغاً أكبر من صفر.";
    else if (amount > from) reason = toInvest ? "المبلغ أكبر من المتاح في الرصيد المالي." : "المبلغ أكبر من المتاح في محفظة استثماراتكِ.";
    return { direction, amount, currency: CURRENCY, fee: 0, source: { account: toInvest ? "financial" : "investment", before: from, after: from - amount },
      destination: { account: toInvest ? "investment" : "financial", before: to, after: to + amount }, allowed: !reason, reason };
  };
  const selectedPreview = (product, pieces) => {
    const t = terms[product], principal = pieces * t.unit_cost, mine = openPieces(product);
    let reason = null;
    if (pieces < t.min_pieces) reason = `الحد الأدنى ${t.min_pieces} قطع.`;
    else if (mine + pieces > t.max_pieces) reason = "تجاوزتِ حدّكِ الأقصى لهذا المنتج.";
    else if (pieces > state.fundable[product]) reason = "العدد أكبر من المتاح للتمويل الآن.";
    else if (principal > state.wallet.available) reason = "رصيد المحفظة لا يكفي لهذه المشاركة.";
    return { product: productOf(product), terms: { id: termsId(product), version: state.termsVersion[product], ...t, effective_at: hoursAgo(240) },
      pieces, principal, profit_at_completion: pieces * t.unit_profit, total_at_completion: principal + pieces * t.unit_profit, currency: CURRENCY,
      wallet: { before: state.wallet.available, after: state.wallet.available - principal }, cap: { max: t.max_pieces, my_open: mine, after: mine + pieces }, fundable: state.fundable[product],
      exclusions: { self: true, team: t.team_policy === "exclude", applies_team: state.role === "supervisor" }, allocation: "oldest_eligible",
      allowed: !reason, reason, shortfall: Math.max(0, principal - state.wallet.available) };
  };
  // `id`: a «المختار» participation carries its request's own id, as on the server (a read by it answers a lost reply).
  const fund = (model, product, pieces, basket = null, id = uid("pos")) => {
    const t = terms[product], principal = pieces * t.unit_cost, no = ++state.positionNo;
    const position = seedPosition({ id, position_no: no, reference: `NC-INV-${no}`, model, product: productOf(product), unit_cost: t.unit_cost, unit_profit: t.unit_profit, pieces, principal,
      terms_version: state.termsVersion[product], team_policy: t.team_policy, confirmed_at: new Date().toISOString(), progress: { waiting: pieces, reserved: 0, awaiting_settlement: 0, settled: 0 },
      remaining_principal: principal, basket, events: [{ at: new Date().toISOString(), kind: "confirmed", label: "تأكدت المشاركة", note: null }] });
    state.positions.unshift(position);
    state.fundable[product] -= pieces;
    state.wallet.active_principal += principal;
    post(model === "basket" ? "basket_fund" : "selected_fund", principal, "position", position.id, position.reference);
    return position;
  };
  const collectivePreview = (c, shares) => {
    const amount = shares * c.share_price, mine = campaignJson(c).my_shares;
    let reason = null;
    if (c.status !== "open") reason = "الاكتتاب في هذه الفرصة مغلق.";
    else if (mine > 0) reason = "لديك اكتتاب في هذه الفرصة. ألغِه أولاً لتغيير عدد الحصص.";
    else if (shares < c.min_shares) reason = `الحد الأدنى ${c.min_shares} حصة.`;
    else if (mine + shares > c.max_shares) reason = "تجاوزتِ الحد الأقصى للحصص في هذه الفرصة.";
    else if (shares > c.remaining_shares) reason = "الحصص المتبقية أقل من العدد المطلوب.";
    else if (amount > state.wallet.available) reason = "رصيد المحفظة لا يكفي لهذا الاكتتاب.";
    const units = c.batch_qty * shares / c.shares_total;
    return { campaign: campaignJson(c), shares, amount, share_of_batch: shares / c.shares_total, profit_at_completion: units * c.unit_profit,
      wallet: { before: state.wallet.available, after: state.wallet.available - amount }, allowed: !reason, reason, shortfall: Math.max(0, amount - state.wallet.available) };
  };

  // ---- what the office does, for the journey to move a record along -------------------------------------------
  state.admin = {
    deposit: (id) => state.deposits.find((d) => d.id === id),
    touch: (d, status, kind, label, note, actor = "admin") => { d.status = status; d.revision++; d.updated_at = new Date().toISOString(); d.events.push({ at: d.updated_at, kind, label, note: note ?? null, actor }); },
    needInfo(id, text) { const d = this.deposit(id); d.shamcash.info_request = text; this.touch(d, "needs_info", "needs_info", "طُلب توضيح", text); },
    reject(id, text) { const d = this.deposit(id); d.shamcash.reject_reason = text; d.shamcash.reviewed_at = new Date().toISOString(); this.touch(d, "rejected", "rejected", "رُفض الطلب", text); },
    confirm(id, amount) {
      const d = this.deposit(id);
      d.confirmed_amount = amount ?? d.amount;
      if (d.cash) { d.cash.confirmed_at = new Date().toISOString(); if (amount && amount !== d.amount) d.cash.difference_reason = "استُلم مبلغ مختلف عن المطلوب"; }
      if (d.shamcash) d.shamcash.reviewed_at = new Date().toISOString();
      if (d.financial) {
        earnings.balance += d.confirmed_amount;
        earnings.entries.unshift({ id: 10000 + d.deposit_no, kind: "courier_deposit", amount: d.confirmed_amount, at: d.cash.confirmed_at });
        d.entry_id = earnings.entries[0].id;
      } else d.entry_id = post(d.cash ? "cash_deposit" : "shamcash_deposit", d.confirmed_amount, "deposit", d.id, d.reference).id;
      this.touch(d, "confirmed", "confirmed", d.cash ? "استلم الكابتن المبلغ" : "تأكد التحويل", null, d.cash ? "captain" : "admin");
    },
    reverse(id, reason) {
      const d = this.deposit(id);
      const entry = post("deposit_reversal", d.confirmed_amount, "deposit", d.id, d.reference, undefined, reason);
      d.reversed = { at: entry.at, reason, entry_id: entry.id };
      d.revision++; d.updated_at = entry.at; d.events.push({ at: entry.at, kind: "reversed", label: "صُحِّح الإيداع", note: reason, actor: "admin" });
    },
    moveTerms(product) { state.termsVersion[product]++; },
    moveCampaign(id) { const c = state.campaigns.find((x) => x.id === id); c.revision++; c.subscribed_shares++; c.remaining_shares--; },
  };

  // ---- the calls ---------------------------------------------------------------------------------------------
  const calls = {
    invest_statement: ({ p_filter = {}, p_offset = 0, p_limit = 30 }) => {
      const rows = state.entries.filter((e) => (!p_filter.group || e.group === p_filter.group) && (!p_filter.direction || e.direction === p_filter.direction)
        && (!p_filter.from || day(e.at) >= p_filter.from) && (!p_filter.to || day(e.at) <= p_filter.to));
      return { currency: CURRENCY, total: rows.length, offset: p_offset, rows: rows.slice(p_offset, p_offset + p_limit) };
    },
    invest_entry: ({ p_id }, j) => {
      const entry = state.entries.find((e) => e.id === p_id);
      if (!entry) return refuse(j, "الحركة غير موجودة.");
      const receipt = entry.ref_type === "transfer" ? state.transfers.get(entry.ref_id) : entry.ref_type === "deposit" ? depositJson(state.deposits.find((d) => d.id === entry.ref_id))
        : state.positions.find((p) => p.id === entry.ref_id) ?? null;
      return { ...entry, receipt: receipt ?? null };
    },
    invest_transfer_preview: ({ p_direction, p_amount }) => transferPreview(p_direction, Number(p_amount)),
    invest_transfer: ({ p_id, p_direction, p_amount }, j) => once(j, p_id, [p_direction, p_amount], () => {
      const preview = transferPreview(p_direction, Number(p_amount));
      if (!preview.allowed) return refuse(j, preview.reason), null;
      const no = ++state.transferNo, toInvest = p_direction === "to_invest";
      const financial = { before: earnings.balance, after: earnings.balance + (toInvest ? -p_amount : p_amount) };
      const investment = { before: state.wallet.available, after: state.wallet.available + (toInvest ? p_amount : -p_amount) };
      const receipt = { id: p_id, transfer_no: no, reference: `NC-TRF-${no}`, direction: p_direction, amount: p_amount, currency: CURRENCY, fee: 0, status: "completed", at: new Date().toISOString(), financial, investment };
      state.transfers.set(p_id, receipt);
      moveFinancial(toInvest ? "invest_transfer_out" : "invest_transfer_in", toInvest ? -p_amount : p_amount, p_id);
      post(toInvest ? "transfer_in" : "transfer_out", p_amount, "transfer", p_id, receipt.reference);
      return () => receipt;
    })?.data,
    invest_transfer_receipt: ({ p_id }, j) => state.transfers.get(p_id) ?? refuse(j, "التحويل غير موجود."),
    invest_deposit_options: () => ({ currency: CURRENCY,
      cash: { enabled: state.features.cash_deposit && !halted(), min: 10000, max: 2000000, areas: [{ id: "area-mazzeh", name: "المزة", province: "دمشق" }, { id: "area-malki", name: "المالكي", province: "دمشق" },
        { id: "area-jamiliyeh", name: "الجميلية", province: "حلب" }], contact: { name: "ليلى حسن", phone: "0912345678" }, last_area_id: "area-mazzeh" },
      shamcash: { enabled: state.features.shamcash && !halted(), min: 5000, max: null },   // no upper limit set
      open: { cash: state.deposits.filter((d) => d.channel === "captain_cash" && d.status === "pending").length, shamcash: state.deposits.filter((d) => d.channel === "shamcash" && pendingDeposits().includes(d)).length } }),
    financial_cash_deposit: (input, j) => {
      if (state.role !== "marketer" && !(state.role === "supervisor" && state.financialDeposit)) return refuse(j, "الحساب غير مؤهل للإيداع");
      const row = calls.invest_cash_deposit_submit(input, j);
      if (!row) return row;
      const d = state.admin.deposit(row.id);
      d.financial = true;
      return depositJson(d);
    },
    invest_cash_deposit_submit: ({ p_id, p_amount, p_area, p_name, p_phone, p_note }, j) => once(j, p_id, [p_amount, p_area, p_name, p_phone, p_note], () => {
      if (state.deposits.some((d) => d.channel === "captain_cash" && d.status === "pending")) return refuse(j, "لديكِ طلب إيداع نقدي مفتوح."), null;
      const no = ++state.depositNo, at = new Date().toISOString();
      const area = { "area-mazzeh": ["المزة", "دمشق"], "area-malki": ["المالكي", "دمشق"], "area-jamiliyeh": ["الجميلية", "حلب"] }[p_area];
      if (!area) return refuse(j, "المنطقة غير متاحة."), null;
      const deposit = { id: p_id, deposit_no: no, reference: `NC-DEP-${no}`, channel: "captain_cash", status: "pending", amount: p_amount, confirmed_amount: null, revision: 1, created_at: at, updated_at: at, entry_id: null, reversed: null,
        cash: cashPart({ area_id: p_area, area: area[0], province: area[1], contact_name: p_name, contact_phone: p_phone, note: p_note }), shamcash: null,
        events: [{ at, kind: "created", label: "أُرسل الطلب", note: null, actor: "you" }] };
      state.deposits.unshift(deposit);
      return () => depositJson(deposit);
    })?.data,
    invest_shamcash_start: ({ p_id, p_amount }, j) => once(j, p_id, [p_amount], () => {
      const no = ++state.depositNo, at = new Date().toISOString();
      const deposit = { id: p_id, deposit_no: no, reference: `NC-DEP-${no}`, channel: "shamcash", status: "awaiting_transfer", amount: p_amount, confirmed_amount: null, revision: 1, created_at: at, updated_at: at, entry_id: null, reversed: null, cash: null,
        shamcash: { destination: { code: "a1b2c3d4e5f60718", name: "NatureCare للتجارة", instructions: "حوّلي المبلغ كاملاً دفعة واحدة، واكتبي رقم الطلب في ملاحظة التحويل.", qr_path: "channel/shamcash-qr.png" },
          reference: null, declared_amount: null, proof_path: null, submitted_at: null, info_request: null, reject_reason: null, reviewed_at: null },
        events: [{ at, kind: "created", label: "أُنشئ رقم الطلب", note: null, actor: "you" }] };
      state.deposits.unshift(deposit);
      return () => depositJson(deposit);
    })?.data,
    invest_shamcash_submit: ({ p_id, p_revision, p_reference, p_amount, p_proof }, j) => {
      const d = state.deposits.find((x) => x.id === p_id);
      if (!d) return refuse(j, "الطلب غير موجود.");
      if (d.revision !== p_revision) return refuse(j, "تغيّر الطلب منذ فتحتِه. راجعي حالته الجديدة.", "NC409");
      if (!["awaiting_transfer", "needs_info"].includes(d.status)) return refuse(j, "لا يمكن إرسال هذا الطلب الآن.");
      // The server stores a normalised reference: spaces out, Arabic digits converted.
      const reference = String(p_reference).replace(/\s+/g, "").replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
      if (state.deposits.some((x) => x !== d && x.shamcash?.reference === reference)) return refuse(j, "رقم العملية مستخدم في طلب آخر.");
      Object.assign(d.shamcash, { reference, declared_amount: p_amount, proof_path: p_proof ?? d.shamcash.proof_path, submitted_at: new Date().toISOString(), info_request: null });
      state.admin.touch(d, "pending_review", "submitted", "أُرسل للتحقق", null, "you");
      return depositJson(d);
    },
    invest_deposit_cancel: ({ p_id, p_reason }, j) => {
      const d = state.deposits.find((x) => x.id === p_id);
      if (!d) return refuse(j, "الطلب غير موجود.");
      if (d.status === "cancelled") return depositJson(d);
      if (!depositJson(d).can.cancel) return refuse(j, "لا يمكن إلغاء هذا الطلب الآن.");
      state.admin.touch(d, "cancelled", "cancelled", "ألغيتِ الطلب", p_reason || null, "you");
      return depositJson(d);
    },
    invest_deposits: ({ p_state = "open", p_offset = 0 }) => {
      const open = pendingDeposits(), done = state.deposits.filter((d) => !open.includes(d)), rows = p_state === "open" ? open : done;
      return { counts: { open: open.length, done: done.length }, total: rows.length, offset: p_offset, rows: rows.slice(p_offset, p_offset + 30).map(depositJson) };
    },
    invest_deposit: ({ p_id }, j) => { const d = state.deposits.find((x) => x.id === p_id); return d ? depositJson(d) : refuse(j, "الطلب غير موجود."); },
    invest_products: () => ({ currency: CURRENCY, rows: ["prod-argan", "prod-rose", "prod-mask"].map((id) => {
      const t = terms[id], mine = openPieces(id), can = state.fundable[id] > 0 && mine < t.max_pieces;
      return { product_id: id, name: productOf(id).name, image: productOf(id).image, category: id === "prod-mask" ? null : "العناية بالبشرة", terms_id: termsId(id), terms_version: state.termsVersion[id],
        unit_cost: t.unit_cost, unit_profit: t.unit_profit, min_pieces: t.min_pieces, max_pieces: t.max_pieces, my_open_pieces: mine, cap_remaining: t.max_pieces - mine, fundable: state.fundable[id],
        can_invest: can, reason: can ? null : "لا مخزون متاح للتمويل الآن", team_policy: t.team_policy, warehouses: t.warehouses };
    }) }),
    invest_selected_preview: ({ p_product, p_pieces }) => selectedPreview(p_product, p_pieces),
    invest_selected_confirm: ({ p_id, p_product, p_pieces, p_terms }, j) => once(j, p_id, [p_product, p_pieces, p_terms], () => {
      if (p_terms !== termsId(p_product)) return refuse(j, "تغيّرت شروط هذا المنتج. راجعي الشروط الجديدة ثم قرّري.", "NC409"), null;
      const preview = selectedPreview(p_product, p_pieces);
      if (!preview.allowed) return refuse(j, preview.reason), null;
      const position = fund("selected", p_product, p_pieces, null, p_id);
      return () => position;
    })?.data,
    invest_positions: ({ p_state = "active", p_offset = 0 }) => {
      const active = state.positions.filter((p) => p.status === "active" || p.status === "held"), done = state.positions.filter((p) => !active.includes(p)), rows = p_state === "active" ? active : done;
      return { counts: { active: active.length, done: done.length }, total: rows.length, offset: p_offset, rows: rows.slice(p_offset, p_offset + 30).map(positionRow) };
    },
    invest_position: ({ p_id }, j) => state.positions.find((p) => p.id === p_id) ?? refuse(j, "المشاركة غير موجودة."),
    invest_campaigns: () => ({ currency: CURRENCY, rows: state.campaigns.map((c) => campaignJson(c)) }),
    invest_campaign: ({ p_id }, j) => { const c = state.campaigns.find((x) => x.id === p_id); return c ? campaignJson(c, true) : refuse(j, "الفرصة غير موجودة."); },
    invest_collective_preview: ({ p_campaign, p_shares }) => collectivePreview(state.campaigns.find((c) => c.id === p_campaign), p_shares),
    invest_collective_subscribe: ({ p_id, p_campaign, p_shares, p_revision }, j) => once(j, p_id, [p_campaign, p_shares, p_revision], () => {
      const c = state.campaigns.find((x) => x.id === p_campaign);
      if (c.revision !== p_revision) return refuse(j, "تغيّرت الفرصة منذ عرضها. راجعي الأرقام الجديدة ثم قرّري.", "NC409"), null;
      const preview = collectivePreview(c, p_shares);
      if (!preview.allowed) return refuse(j, preview.reason), null;
      const no = ++state.positionNo, at = new Date().toISOString(), units = c.batch_qty * p_shares / c.shares_total;
      const position = seedPosition({ id: p_id, position_no: no, reference: `NC-INV-${no}`, model: "collective", status: "held", status_label: POSITION_LABELS.held, product: c.product, unit_cost: c.unit_cost, unit_profit: c.unit_profit,
        pieces: null, shares: p_shares, shares_total: c.shares_total, principal: preview.amount, terms_version: null, team_policy: null, confirmed_at: at, progress: { waiting: units, reserved: 0, awaiting_settlement: 0, settled: 0 },
        remaining_principal: preview.amount, campaign: { id: c.id, title: c.title, reference: c.reference }, can: { cancel: true }, events: [{ at, kind: "subscribed", label: "سُجّل الاكتتاب", note: null }] });
      state.positions.unshift(position);
      c.subscribed_shares += p_shares; c.remaining_shares -= p_shares; c.revision++;
      state.wallet.held += preview.amount;
      post("collective_fund", preview.amount, "campaign", position.id, position.reference);
      return () => position;
    })?.data,
    invest_collective_cancel: ({ p_position, p_request, p_reason }, j) => once(j, p_request, [p_position, p_reason], () => {
      const position = state.positions.find((p) => p.id === p_position);
      if (!position?.can.cancel) return refuse(j, "لا يمكن إلغاء هذا الاكتتاب الآن."), null;
      const c = state.campaigns.find((x) => x.id === position.campaign.id), at = new Date().toISOString();
      Object.assign(position, { status: "cancelled", status_label: POSITION_LABELS.cancelled, can: { cancel: false }, remaining_principal: 0, progress: { waiting: 0, reserved: 0, awaiting_settlement: 0, settled: 0 } });
      position.events.push({ at, kind: "cancelled", label: "أُلغي الاكتتاب", note: p_reason || null });
      c.subscribed_shares -= position.shares; c.remaining_shares += position.shares; c.revision++;
      state.wallet.held -= position.principal;
      post("collective_refund", position.principal, "campaign", position.id, position.reference);
      return () => position;
    })?.data,
    invest_baskets: () => ({ enabled: state.features.baskets, rows: state.features.baskets ? state.baskets.map(basketJson) : [] }),
    invest_basket_preview: ({ p_basket }, j) => {
      const b = state.baskets.find((x) => x.id === p_basket);
      if (!b) return refuse(j, "السلة غير موجودة.");
      const basket = basketJson(b), short = Math.max(0, basket.principal - state.wallet.available);
      const reason = !basket.available ? basket.reason : short ? "رصيد المحفظة لا يكفي للسلة كلها." : null;
      return { basket, wallet: { before: state.wallet.available, after: state.wallet.available - basket.principal }, allowed: !reason, reason, shortfall: short };
    },
    invest_basket_confirm: ({ p_id, p_basket, p_revision, p_terms }, j) => once(j, p_id, [p_basket, p_revision, p_terms], () => {
      const b = state.baskets.find((x) => x.id === p_basket), basket = basketJson(b);
      if (b.revision !== p_revision || basket.items.some((i, n) => i.terms_id !== p_terms[n])) return refuse(j, "تغيّرت شروط السلة. راجعي المعاينة الجديدة ثم قرّري.", "NC409"), null;
      if (!basket.available) return refuse(j, basket.reason), null;
      if (basket.principal > state.wallet.available) return refuse(j, "رصيد المحفظة لا يكفي للسلة كلها."), null;
      const link = { id: b.id, title: b.title, reference: b.reference };
      const made = b.items.map(([product, pieces]) => fund("basket", product, pieces, link));
      return () => ({ basket: link, positions: made.map(positionRow) });
    })?.data,
  };

  state.route = (r, u, j) => {
    const path = u.pathname, method = r.request().method();
    // The private bucket: an upload under her own folder, a signed address, and the image behind it.
    if (path.includes("/storage/v1/object/sign/invest-deposit-proofs/")) {
      if (method === "POST") { const file = path.split("/invest-deposit-proofs/")[1]; state.signed.push(file); j({ signedURL: `/object/sign/invest-deposit-proofs/${file}?token=synthetic` }); }
      else void r.fulfill({ body: PNG, contentType: "image/png", headers: { "access-control-allow-origin": "*" } });
      return true;
    }
    if (path.includes("/storage/v1/object/invest-deposit-proofs/")) {
      const file = decodeURIComponent(path.split("/invest-deposit-proofs/")[1]);
      const mode = (state.fail.upload ?? []).shift();
      if (mode === "offline") { void r.abort("failed"); return true; }
      if (state.uploads.includes(file)) return refuse(j, "The resource already exists", undefined, 409);
      state.uploads.push(file);
      j({ Key: "invest-deposit-proofs/" + file, Id: uid("file") });
      return true;
    }
    const name = path.split("/").pop();
    if (name === "staff_my_profile" && state.role !== "marketer") {
      j({ name: "ليلى حسن", role: state.role, team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false });
      return true;
    }
    if (name === "earnings_my_statement") { j(earnings); return true; }
    if (name === "tsa_payment" && JSON.parse(r.request().postData() || "{}").p_action === "list") {
      j({ enabled: state.role === "marketer" || (state.role === "supervisor" && state.financialDeposit), items: [] });
      return true;
    }
    if (!name.startsWith("invest_") && name !== "financial_cash_deposit") return false;
    // A server older than the app has none of these functions.
    if (state.mode === "missing") return false;
    const input = JSON.parse(r.request().postData() || "{}");
    state.calls.push({ name, input });
    const mode = (state.fail[name] ?? []).shift();
    if (mode === "offline") { void r.abort("failed"); return true; }
    if (mode === "nc409") return refuse(j, "تغيّرت البيانات منذ عرضها. راجعي الحالة الجديدة ثم قرّري.", "NC409");
    if (mode === "nc403") return refuse(j, "هذه الخدمة متوقفة حالياً.", "NC403", 403);
    if (mode === "500") return refuse(j, "تعذّر تنفيذ الطلب الآن.", undefined, 500);
    if (mode === "refuse") return refuse(j, "تعذّر تنفيذ الطلب الآن.");
    if (name === "invest_home") {
      state.homeReads++;
      if (state.mode === "error") return refuse(j, "boom", undefined, 500);
      if (state.delay) setTimeout(() => void j(home()).catch(() => {}), state.delay); else j(home());
      return true;
    }
    if (state.mode === "error") return refuse(j, "القسم متوقف حالياً.", "NC403", 403);
    // The master switch stops new money only: reads, cancelling and transfers back to the financial balance still work.
    if (halted() && (MONEY_IN.has(name) || (name === "invest_transfer" && input.p_direction === "to_invest"))) return refuse(j, "قسم الاستثمار موقوف مؤقتاً.", "NC403", 403);
    const handler = calls[name];
    if (!handler) return false;
    let answered = false;
    const reply = (body, status) => { answered = true; return mode === "lost" ? Promise.resolve() : j(body, status); };
    const result = handler(input, reply);
    if (answered) { if (mode === "lost") void r.abort("failed"); return true; }
    if (result === undefined || result === true) { if (!answered) void r.abort("failed"); return true; }
    if (mode === "lost") { void r.abort("failed"); return true; }
    if (state.delay) setTimeout(() => void j(result).catch(() => {}), state.delay); else j(result);
    return true;
  };
  state.walletNow = wallet;
  state.financialNow = () => earnings.balance;
  state.count = (name) => state.calls.filter((c) => c.name === name).length;
  state.last = (name) => [...state.calls].reverse().find((c) => c.name === name)?.input;
  return state;
}

module.exports = { createInvestFixture, CURRENCY };
