# Investment section: server contract

Contract between the server (`supabase/migrations/20261204*_invest_*.sql`) and the three clients: the marketer app
(marketers and supervisors), the captain app and the admin console. Owner: the server author. A client never changes a
shape here on its own; ask for the change and it is updated here first.

Arabic requirement sources: `requirements-matrix.ar.md` and `open-decisions.ar.md` in this folder.

## 1. Rules that hold for every call

- Every function is `public.<name>`, `security definer`, `search_path = ''`, executable by `authenticated` only.
- All money, stock, eligibility and limit checks run on the server. A client check is only a courtesy.
- Money is a JSON number with at most two decimals. `currency` is the display label of the one system currency
  (`naturecare_private.currency_label()`, today `ل.س`). Every record stores the currency it was made in. No conversion.
- Dates are ISO timestamps (UTC). A "day" is a Damascus day (`Asia/Damascus`).
- Errors carry an Arabic `message` meant for the user. Show it as text.
  - SQLSTATE `NC409`: the record or its terms changed since the client read them (stale `revision`, new terms version,
    campaign moved on). Reload, show the new state, let the user decide again.
  - SQLSTATE `NC403`: the section or the channel is switched off, or the account is not eligible.
  - **The master switch stops new money only.** With `enabled: false` new deposits, new participations and
    `to_invest` transfers answer `NC403` (the transfer preview answers `allowed: false` with the reason). Reading
    (statement, entries, deposits, receipts), cancelling, `to_wallet` transfers, a captain confirming cash already in
    hand, an administrator deciding a Sham Cash request already sent, and corrections all stay open, so switching the
    section off never strands money. `invest_home` still answers `enabled: false`; `invest_deposit_options` answers
    both channels `enabled: false`.
  - Any other error: refuse and show the message.
  - `PGRST202` / `42883` (function missing): the server is older than the client. Treat the feature as not available.
- **Idempotency.** Every write takes a UUID made by the client (`p_id` is the id of the record being created,
  `p_request` is the id of one action on an existing record). Sending the same call again returns the stored result
  and writes nothing. Reusing the UUID with different arguments is refused («طلب مكرر ببيانات مختلفة»). After a lost
  reply the client repeats the same call with the same UUID; it never makes a new one for the same intent.
- `revision` is an integer on records that change. Writes on an existing record send the `revision` they read.
- Reference strings: transfer `NC-TRF-<no>`, deposit `NC-DEP-<no>`, participation `NC-INV-<no>`, campaign
  `NC-CMP-<no>`, settlement run `NC-SET-<no>`.

## 2. Accounts and balances

Two accounts per person inside one shared ledger:

| Account | Table | Notes |
|---|---|---|
| Financial («الرصيد المالي») | `naturecare_private.ledger_entries` | Unchanged. New kinds `invest_transfer_out` (negative) and `invest_transfer_in` (positive). |
| Investment («محفظة استثماراتي») | `naturecare_private.invest_entries` | New. Immutable, unique `dedupe_key`, stores `balance_after`. |

Investment wallet figures (object `wallet` everywhere):

| Field | Meaning |
|---|---|
| `available` | Sum of investment entries. The only money that can fund a participation or be transferred out. |
| `held` | Principal of collective subscriptions whose campaign has not been activated yet. Already deducted from `available`. |
| `active_principal` | Funded principal not yet recovered, for active participations. Not liquid. |
| `recovered_principal` | Principal returned by settlements so far (statistic). |
| `realized_profit` | Profit paid by settlements so far (statistic; already inside `available` once). |
| `withdrawable` | What can be transferred to the financial account now. Equals `available` today; kept separate on purpose. |
| `pending_deposits`, `pending_deposit_count` | Deposit requests not yet confirmed. Never part of `available`. |

Investment entry kinds (`invest_entries.kind`), with sign:

| Kind | Sign | Arabic title |
|---|---|---|
| `transfer_in` | + | تحويل من الرصيد المالي |
| `transfer_out` | − | تحويل إلى الرصيد المالي |
| `cash_deposit` | + | إيداع نقدي عبر الكابتن |
| `shamcash_deposit` | + | إيداع شام كاش |
| `deposit_reversal` | − | تصحيح إيداع |
| `selected_fund` | − | مشاركة في منتج |
| `basket_fund` | − | مشاركة ضمن سلة |
| `collective_fund` | − | اكتتاب في فرصة جماعية |
| `collective_refund` | + | ردّ اكتتاب |
| `principal_return` | + | أصل مسترد |
| `profit` | + | ربح محقق |
| `close_return` | + | أصل مردود عند الإقفال |
| `admin_adjust` | ± | تصحيح إداري |

## 3. Investor calls (marketer app; role marketer or supervisor)

### 3.1 `invest_home()` → object

```jsonc
{
  "enabled": true,            // master switch. false: show the existing «قيد الإعداد» intro and nothing else
  "eligible": true,           // activated marketer or supervisor
  "reason": null,             // Arabic text when eligible is false
  "role": "marketer",         // "marketer" | "supervisor"
  "currency": "ل.س",
  "features": { "selected": true, "collective": true, "baskets": false, "transfers": true,
                "cash_deposit": true, "shamcash": false },
  "wallet": { "available": 0, "held": 0, "active_principal": 0, "recovered_principal": 0, "realized_profit": 0,
              "withdrawable": 0, "pending_deposits": 0, "pending_deposit_count": 0 },
  "financial": { "available": 0 },
  "positions": { "active": 0, "completed": 0, "pieces_waiting": 0, "pieces_reserved": 0,
                 "pieces_awaiting_settlement": 0, "pieces_settled": 0 },
  "rules": { "team_policy": "exclude",          // general setting: "exclude" | "count"
             "allocation": "oldest_eligible",
             "settlement": "daily", "timezone": "Asia/Damascus",
             "pending_decisions": true },       // true while owner decisions are open: show the neutral notice
  "as_of": "2026-12-04T09:00:00Z"
}
```

When `enabled` is false only `enabled`, `eligible`, `reason`, `role`, `currency` are present. The exception is a person
who still has money, an active participation or an open deposit request here: she also gets `"stopped": true`,
`wallet`, `financial`, `positions`, `rules`, `as_of` and `features` (everything false except `transfers`, which follows its own switch), so
the app shows a limited hub: her figures, statement, participations, deposit requests (cancel only) and the transfer
back to her financial account. Anything that brings new money in answers `NC403`.

### 3.2 Statement

`invest_statement(p_filter jsonb default '{}', p_offset int default 0, p_limit int default 30)` → object

`p_filter`: `{ "group": "transfer"|"deposit"|"funding"|"settlement"|"adjust"|null, "direction": "in"|"out"|null,
"from": "2026-12-01"|null, "to": "2026-12-04"|null }` (dates are Damascus days, inclusive).

```jsonc
{ "currency": "ل.س", "total": 12, "offset": 0,
  "rows": [ { "id": "uuid", "seq": 31, "at": "…", "kind": "transfer_in", "group": "transfer", "title": "تحويل من الرصيد المالي",
              "direction": "in", "amount": 50000, "status": "posted", "reference": "NC-TRF-12",
              "before": 0, "after": 50000, "ref_type": "transfer", "ref_id": "uuid", "note": null } ] }
```

`ref_type` is `transfer` | `deposit` | `position` | `campaign` | `settlement` | `adjust`. `amount` is always positive;
`direction` carries the sign.

`invest_entry(p_id uuid)` → one row as above plus `"receipt"`: the linked object (`transfer`, `deposit` or `position`
JSON below) so a receipt sheet needs one call.

### 3.3 Internal transfer (both directions)

`invest_transfer_preview(p_direction text, p_amount numeric)` → object. `p_direction`: `to_invest` | `to_wallet`.

```jsonc
{ "direction": "to_invest", "amount": 50000, "currency": "ل.س", "fee": 0,
  "source": { "account": "financial", "before": 120000, "after": 70000 },
  "destination": { "account": "investment", "before": 0, "after": 50000 },
  "allowed": true, "reason": null }
```

`invest_transfer(p_id uuid, p_direction text, p_amount numeric)` → receipt

```jsonc
{ "id": "uuid", "transfer_no": 12, "reference": "NC-TRF-12", "direction": "to_invest", "amount": 50000,
  "currency": "ل.س", "fee": 0, "status": "completed", "at": "…",
  "financial": { "before": 120000, "after": 70000 }, "investment": { "before": 0, "after": 50000 } }
```

`invest_transfer_receipt(p_id uuid)` → the same receipt. `earnings_my_statement()` entries of kinds
`invest_transfer_out` / `invest_transfer_in` now carry `"invest_transfer_id"`, so the receipt opens from the financial
statement too.

`to_invest` needs an eligible account; `to_wallet` is open to anyone who holds a wallet. `transfers_enabled: false`
stops both. A preview that is not allowed still returns the figures with `allowed: false` and the `reason`.

Rules: only `available` on the source side; active principal, held amounts and pending deposits cannot move; same
currency; no fee; one transaction writes both entries or none.

### 3.4 Deposits

`invest_deposit_options()` → object

```jsonc
{ "currency": "ل.س",
  "cash": { "enabled": true, "min": 10000, "max": 5000000,
            "areas": [ { "id": "uuid", "name": "المزة", "province": "دمشق" } ],
            "contact": { "name": "…", "phone": "…" },          // prefill from the account
            "last_area_id": "uuid" },
  "shamcash": { "enabled": false, "min": 10000, "max": 5000000 },   // destination is NOT here: only after start
  "open": { "cash": 0, "shamcash": 0 } }
```

Deposit JSON (used by every deposit call):

```jsonc
{ "id": "uuid", "deposit_no": 31, "reference": "NC-DEP-31", "channel": "captain_cash",   // | "shamcash"
  "status": "pending", "status_label": "بانتظار الكابتن", "amount": 200000, "confirmed_amount": null,
  "currency": "ل.س", "revision": 1, "created_at": "…", "updated_at": "…", "entry_id": null,
  "can": { "cancel": true, "submit": false },
  "reversed": null,              // or { "at": "…", "reason": "…", "entry_id": "uuid" } after an admin correction
  "cash": { "area_id": "uuid", "area": "المزة", "province": "دمشق", "captain_name": "…", "captain_phone": "…",
            "contact_name": "…", "contact_phone": "…", "note": null,
            "difference_reason": null, "confirmed_at": null, "decline_reason": null },
  "shamcash": null,
  "events": [ { "at": "…", "kind": "created", "label": "أُنشئ الطلب", "note": null, "actor": "you" } ] }
```

For `channel: "shamcash"` the `cash` key is null and:

```jsonc
"shamcash": { "destination": { "code": "…", "name": "…", "instructions": "…", "qr_path": null },   // snapshot at start
              "reference": null, "declared_amount": null, "proof_path": null, "submitted_at": null,
              "info_request": null, "reject_reason": null, "reviewed_at": null }
```

Statuses and labels:

| Channel | `status` | Label | Balance effect |
|---|---|---|---|
| captain_cash | `pending` | بانتظار الكابتن | none |
| captain_cash | `confirmed` | تم استلام الإيداع | wallet + received amount, captain custody + same amount, once |
| captain_cash | `declined` | تعذّر الاستلام | none |
| captain_cash | `cancelled` | أُلغي الطلب | none |
| shamcash | `awaiting_transfer` | بانتظار تحويلك | none |
| shamcash | `pending_review` | بانتظار التحقق | none |
| shamcash | `needs_info` | مطلوب توضيح | none |
| shamcash | `confirmed` | تم اعتماد الإيداع | wallet + verified amount, once |
| shamcash | `rejected` | رُفض الطلب | none (no external refund implied) |
| shamcash | `cancelled` | أُلغي الطلب | none |

Rules added after the independent review (3 December 2026):

- A captain confirms the requested amount or less (less needs a reason). More than requested is refused («المبلغ
  المستلم أكبر من المطلوب…»): extra cash needs a new request.
- An administrator's verified reference accepts the same characters as the investor's (`A-Z a-z 0-9 . _ : / # -`;
  Arabic and Persian digits are read as digits). Two references are the same transfer when their letters and digits
  match, whatever the case and punctuation; destination codes are compared the same way.
- `invest_admin_cash_deposit(…, 'reverse', …)` also corrects a confirmed **Sham Cash** deposit (wallet entry only, no
  custody). A corrected approval frees its reference, so the transfer can be approved for its real owner.
- In `events[]`, an administrator's note reaches the investor only on `needs_info`, `rejected`, `cancelled` and
  `reversed`; the administration sees every note.

A corrected cash deposit keeps `status: "confirmed"` and carries `reversed`; its wallet entry of kind
`deposit_reversal` is in the statement.

`events[].actor` is `you` | `captain` | `admin` | `system`. `events[].kind` is one of `created`, `assigned`,
`submitted`, `needs_info`, `confirmed`, `declined`, `rejected`, `cancelled`, `reversed`.

Calls:

- `invest_cash_deposit_submit(p_id uuid, p_amount numeric, p_area uuid, p_name text, p_phone text, p_note text)` →
  deposit. The area's captain is assigned by the server. One open cash request per person.
- `invest_shamcash_start(p_id uuid, p_amount numeric)` → deposit (`awaiting_transfer`) with the destination snapshot.
  The server checks the channel is enabled and valid at this moment.
- `invest_shamcash_submit(p_id uuid, p_revision int, p_reference text, p_amount numeric, p_proof text)` → deposit
  (`pending_review`). Also the answer to `needs_info`. `p_proof` is a storage path or null.
- `invest_deposit_cancel(p_id uuid, p_reason text)` → deposit. Allowed in `pending`, `awaiting_transfer`,
  `pending_review`, `needs_info`.
- `invest_deposits(p_state text default 'open', p_offset int default 0)` →
  `{ "counts": { "open": 1, "done": 4 }, "total": 1, "offset": 0, "rows": [ deposit… ] }` (`p_state`: `open` | `done`).
- `invest_deposit(p_id uuid)` → deposit.

Proof files: private bucket `invest-deposit-proofs`, object path `<auth user id>/<deposit id>/<file name>`, JPEG, PNG,
WebP or PDF up to 5 MB. The owner uploads while her request is `awaiting_transfer` or `needs_info` and reads her own
files; admins read all. Nothing is updated or deleted. Captains have no access. The app never asks for a Sham Cash
password or login code.

The channel's optional QR image lives in the same private bucket under `channel/<file name>` (one level, a new file
name for every upload). Admins upload it and save the path in `settings.shamcash_qr_path`; any sales account can read
it, so the apps show it with a signed URL made from `destination.qr_path`.

### 3.5 «استثماري المختار» (pick a product)

`invest_products()` → object

```jsonc
{ "currency": "ل.س",
  "rows": [ { "product_id": "uuid", "name": "…", "image": "https://…"|null, "category": "…"|null,
              "terms_id": "uuid", "terms_version": 3, "unit_cost": 100000, "unit_profit": 10000,
              "min_pieces": 5, "max_pieces": 10, "my_open_pieces": 0, "cap_remaining": 10,
              "fundable": 40,                 // pieces that can still be funded now (cap, stock, reserve)
              "can_invest": true, "reason": null,   // reason: paused / no quantity / cap reached…
              "team_policy": "exclude",       // effective policy for a new participation: "exclude" | "count"
              "warehouses": ["المستودع الرئيسي"]|null } ] }
```

`invest_selected_preview(p_product uuid, p_pieces int)` → object

```jsonc
{ "product": { "id": "uuid", "name": "…", "image": null },
  "terms": { "id": "uuid", "version": 3, "unit_cost": 100000, "unit_profit": 10000, "min_pieces": 5, "max_pieces": 10,
             "team_policy": "exclude", "warehouses": null, "effective_at": "…" },
  "pieces": 5, "principal": 500000, "profit_at_completion": 50000, "total_at_completion": 550000,
  "currency": "ل.س",
  "wallet": { "before": 600000, "after": 100000 },
  "cap": { "max": 10, "my_open": 0, "after": 5 },
  "fundable": 40,
  "exclusions": { "self": true, "team": true, "applies_team": false },   // applies_team: the investor is a supervisor
  "allocation": "oldest_eligible",
  "allowed": true, "reason": null, "shortfall": 0 }      // shortfall: money missing in the investment wallet
```

`invest_selected_confirm(p_id uuid, p_product uuid, p_pieces int, p_terms uuid)` → position JSON. `p_terms` is the
`terms.id` shown in the preview; a newer version raises `NC409`.

### 3.6 Participations

Position JSON:

```jsonc
{ "id": "uuid", "position_no": 45, "reference": "NC-INV-45", "model": "selected",    // | "collective" | "basket"
  "status": "active",            // "held" (collective before activation) | "active" | "completed" | "closed" | "cancelled"
  "status_label": "نشطة",
  "product": { "id": "uuid", "name": "…", "image": null },
  "currency": "ل.س", "unit_cost": 100000, "unit_profit": 10000,
  "pieces": 5,                   // selected and basket; null for collective
  "shares": null, "shares_total": null,     // collective only
  "principal": 500000, "terms_version": 3, "team_policy": "exclude", "confirmed_at": "…",
  "progress": { "waiting": 2, "reserved": 1, "awaiting_settlement": 0, "settled": 2 },   // pieces; collective: batch units
  "recovered_principal": 200000, "realized_profit": 20000, "remaining_principal": 300000,
  "campaign": null, "basket": null,          // { "id","title","reference" } when relevant
  "can": { "cancel": false },
  "settlements": [ { "at": "…", "day": "2026-12-04", "pieces": 2, "principal": 200000, "profit": 20000,
                     "reference": "NC-SET-3" } ],
  "events": [ { "at": "…", "kind": "confirmed", "label": "تأكدت المشاركة", "note": null } ] }
```

`progress` meanings: `waiting` = funded pieces with no linked sale; `reserved` = linked to an order still on its way;
`awaiting_settlement` = delivered and collected, waiting for the daily run; `settled` = paid.

- `invest_positions(p_state text default 'active', p_offset int default 0)` →
  `{ "counts": { "active": 2, "done": 1 }, "total": 2, "offset": 0, "rows": [ position without settlements/events ] }`
  (`p_state`: `active` covers `held` and `active`; `done` covers the rest).
- `invest_position(p_id uuid)` → position.

### 3.7 Collective opportunities

Campaign JSON:

```jsonc
{ "id": "uuid", "campaign_no": 4, "reference": "NC-CMP-4", "title": "…", "note": "…"|null,
  "status": "open",          // "open" (subscription) | "active" | "closed" | "cancelled"   (drafts are admin only)
  "status_label": "الاكتتاب مفتوح",
  "product": { "id": "uuid", "name": "…", "image": null },
  "currency": "ل.س", "batch_qty": 100, "shares_total": 100, "share_price": 100000,
  "unit_cost": 100000, "unit_profit": 10000, "min_shares": 1, "max_shares": 20,
  "subscribed_shares": 60, "remaining_shares": 40, "my_shares": 10,
  "opens_at": "…", "closes_at": "…", "activated_at": null, "closed_at": null,
  "sold_units": 0, "settled_units": 0, "revision": 3 }
```

- `invest_campaigns()` → `{ "currency": "ل.س", "rows": [ campaign… ] }` (open and active ones, plus any I am in).
- `invest_campaign(p_id uuid)` → campaign plus `"my_position": position|null`.
- `invest_collective_preview(p_campaign uuid, p_shares int)` →
  `{ "campaign": campaign, "shares": 10, "amount": 1000000, "share_of_batch": 0.1, "profit_at_completion": 100000,
     "wallet": { "before": …, "after": … }, "allowed": true, "reason": null, "shortfall": 0 }`
- `invest_collective_subscribe(p_id uuid, p_campaign uuid, p_shares int, p_revision int)` → position (`held`).
- `invest_collective_cancel(p_position uuid, p_request uuid, p_reason text)` → position (`cancelled`); only while the
  campaign is still `open`.

Formula at each settlement run, cumulative: principal = `q/N × s × c`, profit = `q/N × s × p`, where `s` is the
number of batch units sold, delivered and collected so far. The amount paid is the cumulative entitlement minus what
was already paid, rounded down to two decimals; closing pays the rounding remainder once.

### 3.8 Baskets (optional, off by default)

- `invest_baskets()` → `{ "enabled": false, "rows": [ basket… ] }`
- Basket JSON: `{ "id","title","note","revision","status":"enabled", "items":[ { "product":{…}, "pieces":5,
  "terms_id":"uuid","terms_version":3,"unit_cost":…,"unit_profit":…,"team_policy":"exclude","fundable":40,
  "allowed":true,"reason":null } ], "principal":…, "profit_at_completion":…, "available":true, "reason":null }`
- `invest_basket_preview(p_basket uuid)` → `{ "basket": basket, "wallet": { "before","after" }, "allowed", "reason",
  "shortfall" }`
- `invest_basket_confirm(p_id uuid, p_basket uuid, p_revision int, p_terms uuid[])` →
  `{ "basket": { "id","title","reference" }, "positions": [ position… ] }`. All components or nothing. `p_terms` are
  the `terms_id` values of the preview in item order; any difference raises `NC409`. No substitution, no partial
  acceptance.

## 4. Captain calls

The captain sees deposits assigned to them only, and nothing about participations or profits.

- `captain_invest_deposits(p_state text default 'open', p_offset int default 0)` →

```jsonc
{ "custody": 350000, "currency": "ل.س", "counts": { "open": 1, "done": 3 }, "total": 1, "offset": 0,
  "rows": [ { "id": "uuid", "deposit_no": 31, "reference": "NC-DEP-31", "status": "pending", "status_label": "بانتظار الاستلام",
              "amount": 200000, "currency": "ل.س", "revision": 1, "created_at": "…",
              "name": "…", "phone": "…", "area": "المزة", "note": null,
              "received": null, "difference_reason": null, "custody_before": null, "custody_after": null,
              "confirmed_at": null, "decline_reason": null, "reversed": false } ] }
```

- `captain_confirm_invest_deposit(p_id uuid, p_revision int, p_received numeric, p_reason text default null)` →
  receipt. `p_received` is the cash actually taken. If it differs from `amount`, `p_reason` is required. The wallet is
  credited with `p_received`, and custody rises by the same amount, once. A repeated call returns the same receipt.

```jsonc
{ "id": "uuid", "deposit_no": 31, "reference": "NC-DEP-31", "name": "…", "requested": 200000, "received": 200000,
  "difference": 0, "difference_reason": null, "currency": "ل.س",
  "custody_before": 350000, "custody_after": 550000, "confirmed_at": "…" }
```

- `captain_decline_invest_deposit(p_id uuid, p_revision int, p_reason text)` → the row (`declined`).

Custody ledger: new kinds `invest_deposit` (direction in, title «استلام إيداع محفظة») and
`invest_deposit_reversal` (out, «تصحيح إيداع محفظة»). `captain_custody_log` rows of these kinds carry
`invest_deposit_id`, `deposit_no`, `party`. `captain_account_overview` adds
`"invest_deposits": { "count": n, "total": x }`; `captain_round_preview` money adds `"invest_deposits": x`;
`captain_balances.balance` includes them.

## 5. Admin calls (full admin only)

Lists take `p_filters jsonb` and `p_offset int`, return `{ "total", "offset", "rows", … }`, 50 rows a page.

| Call | Purpose |
|---|---|
| `invest_admin_overview()` | Settings, totals, attention counters, job state, open decisions. |
| `invest_admin_settings(p_settings jsonb default null)` | Read (null) or save. Save needs the `revision` read. |
| `invest_admin_products(p_filters, p_offset)` | Products with investment terms, funded pieces and coverage. |
| `invest_admin_product(p_product uuid)` | Current terms, versions, statistics for one product. |
| `invest_admin_save_product_terms(p_request uuid, p_product uuid, p_data jsonb)` | New terms version. |
| `invest_admin_deposits(p_filters, p_offset)` | Deposit requests of both channels. |
| `invest_admin_deposit(p_id uuid)` | One deposit with events, proof and possible duplicates. |
| `invest_admin_shamcash_decide(p_id uuid, p_request uuid, p_revision int, p_action text, p_amount numeric, p_reference text, p_note text)` | `confirm` / `need_info` / `reject`. |
| `invest_admin_cash_deposit(p_id uuid, p_request uuid, p_revision int, p_action text, p_payload jsonb)` | `assign` / `cancel` / `reverse`. |
| `invest_admin_wallets(p_filters, p_offset)` | Per-person investment balances. |
| `invest_admin_statement(p_user uuid, p_offset int default 0)` | One person's investment statement. |
| `invest_admin_adjust(p_id uuid, p_user uuid, p_amount numeric, p_reason text)` | Correction entry. |
| `invest_admin_transfers(p_filters, p_offset)` | Internal transfers. |
| `invest_admin_positions(p_filters, p_offset)` | Participations of every model. |
| `invest_admin_position(p_id uuid)` | One participation with links and settlements. |
| `invest_admin_close_position(p_id uuid, p_request uuid, p_revision int, p_reason text)` | Early close (needs the early-close setting). |
| `invest_admin_campaigns(p_filters, p_offset)` | Collective campaigns including drafts. |
| `invest_admin_campaign(p_id uuid)` | One campaign with subscribers. |
| `invest_admin_campaign_save(p_id uuid, p_revision int, p_data jsonb)` | Create (revision 0) or edit a draft. |
| `invest_admin_campaign_action(p_id uuid, p_request uuid, p_revision int, p_action text, p_payload jsonb)` | `open` / `activate` / `cancel` / `close`. |
| `invest_admin_baskets()` | Baskets. |
| `invest_admin_basket_save(p_id uuid, p_revision int, p_data jsonb)` | Create or edit a basket. |
| `invest_admin_sales(p_filters, p_offset)` | Sale items seen by the engine: attribution, links, exclusion reasons. |
| `invest_admin_sale_attribution(p_item uuid, p_request uuid, p_attribution text, p_seller uuid, p_note text)` | Correct an attribution (new version). |
| `invest_admin_coverage()` | Per product: funded, stock in scope, uncovered. |
| `invest_admin_settlements(p_offset int default 0)` | Settlement runs. |
| `invest_admin_settlement_preview(p_mode text default 'closed_days')` | What a run would pay, without writing. |
| `invest_admin_run_settlement(p_request uuid, p_mode text default 'closed_days')` | Run now (`closed_days` or `now`). |
| `invest_admin_log(p_filters, p_offset)` | Change and action log. |

### 5.0 Shapes of the list and detail calls

Agreed with the console team. Every position JSON (investor and admin) also carries `"revision"`.

- `invest_admin_overview()` → `{ "settings": <5.1>, "currency", "totals": { "wallets", "available", "held",
  "active_principal", "recovered_principal", "realized_profit", "pending_deposits", "pending_deposit_count" },
  "attention": { "shamcash_review", "cash_pending", "sales_review", "uncovered_products", "disputed_links" },
  "job": { "scheduled", "awaiting_links", "last_run": <run JSON>|null }, "as_of" }`
- `invest_admin_wallets(p_filters { "q" }, p_offset)` → `{ "currency", "total", "offset", "rows": [ { "user_id",
  "user_name", "user_phone", "user_role", "wallet": <wallet of section 2>, "positions_active", "last_entry_at" } ] }`
- `invest_admin_statement(p_user, p_offset)` → `{ "user": { "id","name","phone","role" }, "wallet": <wallet>,
  "currency", "total", "offset", "rows": [ <statement row 3.2> ] }`
- `invest_admin_adjust(p_id, p_user, p_amount, p_reason)`: `p_amount` is signed (+ credit, − debit), the reason is
  required; returns the statement row written.
- `invest_admin_transfers(p_filters { "direction": "to_invest"|"to_wallet"|null, "q" }, p_offset)` → rows = transfer
  receipt (3.3) plus `"user_id"`, `"user_name"`, `"user_phone"`.
- `invest_admin_positions(p_filters { "model", "status": <status>|"open"|"done"|null, "q" }, p_offset)` → rows =
  position (3.6, without settlements/events) plus `"user_id"`, `"user_name"`, `"user_phone"`.
- `invest_admin_position(p_id)` → position (3.6) plus `"user_id"`, `"user_name"`, `"user_phone"`,
  `"links": [ { "id","order_no","qty","status","at" } ]`, `"can": { "close" }`.
- `invest_admin_campaigns(p_filters { "status", "q" }, p_offset)` → rows = admin campaign JSON without subscribers.
  The admin campaign JSON also carries `"warehouse_ids"` and `"warehouses"`. `invest_admin_campaign_save`: `p_id` is a
  client UUID on create (revision 0); returns the admin campaign JSON.
- `invest_admin_baskets()` → `{ "enabled", "rows": [ <basket 3.8> ] }` with `"status"`: `preview` | `enabled` |
  `disabled`. `invest_admin_basket_save` `p_data` = `{ "title","note","status","items": [ { "product_id","pieces" } ] }`
  (2–3 items, whole pieces); `p_id` is a client UUID with revision 0 on create; returns the basket.
- `invest_admin_sales(p_filters { "attribution", "state", "link_status", "q" }, p_offset)` → rows as 5.5.
  `link_status` (`disputed` | `reserved` | `eligible` | `settled` | `released` | null) keeps items having at least one
  link in that status. `invest_admin_sale_attribution` returns the row; `p_seller` is a staff user id or null.
- `invest_admin_coverage()` → `{ "currency", "rows": [ { "product_id","name","image","enabled","paused",
  "funded_open","stock_in_scope","order_reserved","fundable","uncovered" } ] }`
- `invest_admin_settlements(p_offset)` → `{ "total", "offset", "rows": [ <run JSON> ] }`.
  `invest_admin_settlement_preview(p_mode)` → `{ "mode","cutoff","enabled","currency","links","pieces","principal",
  "profit","positions","rows": [ { "position_id","reference","user_name","model","pieces","principal","profit" } ] }`.
  `invest_admin_run_settlement` → run JSON.
- `invest_admin_log(p_filters { "entity", "q" }, p_offset)` → rows: `[ { "id","at","actor_kind","actor_name","entity",
  "entity_id","reference","action","label","note" } ]` (`label` is the Arabic title of the action).

Cash `assign`: the console takes the captains from `commerce_admin_data`. `captain_balances` gets one new last column
`invest_deposits_total` (confirmed wallet deposits received by that captain, net of reversals); `balance` includes it.

### 5.1 Settings JSON

```jsonc
{ "revision": 4, "enabled": false,
  "selected_enabled": false, "collective_enabled": false, "baskets_enabled": false, "transfers_enabled": true,
  "cash_deposit_enabled": false, "cash_deposit_min": 0, "cash_deposit_max": null,
  "shamcash_enabled": false, "shamcash_code": null, "shamcash_name": null, "shamcash_instructions": null,
  "shamcash_qr_path": null, "shamcash_min": 0, "shamcash_max": null,
  "team_sales_policy": "exclude",           // "exclude" | "count"
  "settlement_enabled": false,              // daily job writes payouts only when true
  "early_close_enabled": false,             // open decision: closing with unsold pieces
  "allocation_policy": "oldest_eligible",   // the only implemented rule; an open decision
  "currency": "ل.س", "updated_at": "…", "updated_by": "…", "job_scheduled": false }
```

Saving sends any subset of the writable keys plus `revision`. `shamcash_enabled: true` needs a valid code and a name.
The read-only keys (`currency`, `updated_at`, `updated_by`, `job_scheduled`) are ignored when sent back; an unknown
key or a different `allocation_policy` is refused. `shamcash_qr_path` is `channel/<file name>` or null.

### 5.2 Product terms

`p_data` of `invest_admin_save_product_terms`:

```jsonc
{ "enabled": true, "paused": false, "unit_cost": 100000, "unit_profit": 10000, "min_pieces": 5, "max_pieces": 10,
  "eligible_qty": 100, "reserve_qty": 0, "warehouse_ids": null,      // null = every warehouse
  "team_policy": "inherit",                                           // "inherit" | "exclude" | "count"
  "effective_at": null,                                               // null = now; a future time is allowed
  "note": null }
```

Terms JSON returned (`invest_admin_product().current`, and each item of `versions`):

```jsonc
{ "id": "uuid", "product_id": "uuid", "version": 3, "enabled": true, "paused": false, "unit_cost": 100000,
  "unit_profit": 10000, "currency": "ل.س", "min_pieces": 5, "max_pieces": 10, "eligible_qty": 100, "reserve_qty": 0,
  "warehouse_ids": null, "warehouses": null, "team_policy": "inherit", "effective_team_policy": "exclude",
  "effective_at": "…", "created_at": "…", "created_by": "…", "note": null }
```

`invest_admin_product` returns `{ "product": { "id","name","image","active" }, "current": terms|null,
"pending": terms|null, "versions": [terms…], "stats": { "funded_open": 12, "stock_in_scope": 60, "order_reserved": 4,
"fundable": 48, "uncovered": 0, "positions_active": 3, "investors": 2 }, "warehouses": [ { "id","name" } ],
"general_team_policy": "exclude" }`.

A participation stores its own cost, profit, currency, limits version and effective team policy at confirmation.
Later versions never change it.

### 5.3 Deposits

`p_filters`: `{ "channel": "captain_cash"|"shamcash"|null, "status": <status>|"open"|"done"|null, "q": "text" }`
(`q` matches number, reference, name, phone).

Row: the deposit JSON of section 3.4 plus `"user_id"`, `"user_name"`, `"user_phone"`, `"user_role"`, `"captain_id"`,
`"custody_before"`, `"custody_after"`, `"cancel_reason"`, `"verified_reference"`, `"duplicates": n` (other requests
to the same destination carrying the same Sham Cash reference). The list also returns `"currency"`.

`invest_admin_deposit` adds `"proof": { "bucket": "invest-deposit-proofs", "path": "…" }|null` and
`"duplicate_rows": [ { "id","reference","user_name","status","amount" } ]`.

`invest_admin_shamcash_decide`:

- `confirm`: `p_amount` is the verified amount, `p_reference` the verified transfer reference. Writes the status, the
  wallet entry, the receipt and the notice once. The same destination account and reference can be confirmed in one
  request only, also when two admins confirm at the same moment.
- `need_info`: `p_note` is the question shown to the user.
- `reject`: `p_note` is the reason. Rejecting never refunds outside the app.

`invest_admin_cash_deposit` actions: `assign` (`p_payload.captain_id`), `cancel` (`p_payload.reason`, only before
the cash was taken), `reverse` (`p_payload.reason`, after confirmation: one correcting wallet entry and one correcting
custody entry; refused when the wallet's available balance is lower than the amount).

### 5.4 Campaigns

`p_data` of `invest_admin_campaign_save`:

```jsonc
{ "title": "…", "note": null, "product_id": "uuid", "batch_qty": 100, "shares_total": 100,
  "unit_cost": 100000, "unit_profit": 10000, "min_shares": 1, "max_shares": 20,
  "opens_at": null, "closes_at": "…", "warehouse_ids": null }
```

`share_price = batch_qty × unit_cost / shares_total` and must be exact to two decimals.

Admin campaign JSON = campaign JSON of 3.7 plus `"status"` may be `draft`, and `"subscribers": [ { "user_id",
"user_name","shares","amount","position_id","status" } ]`, `"can": { "open","activate","cancel","close" }`.

Actions: `open` (draft → subscription), `activate` (needs every share subscribed; fixes `N` and the batch before any
sale counts), `cancel` (before activation: every subscription is refunded once), `close` (after the whole batch is
settled; with unsold units only when `early_close_enabled`).

### 5.5 Sales and settlement

Sale item row (`invest_admin_sales`):

```jsonc
{ "order_item_id": "uuid", "order_id": "uuid", "order_no": 120, "product": { "id","name" }, "qty": 3,
  "source": "marketer_app", "seller_name": "…"|null, "seller_role": "marketer"|null, "supervisor_name": "…"|null,
  "attribution": "seller",        // "seller" | "company" | "review" | "personal"
  "attribution_version": 1, "state": "open",   // "open" | "eligible" | "void"
  "order_created_at": "…", "eligible_at": null,
  "linked": 2, "unlinked": 1,
  "void_reason": null,            // "written_off" when the carrier's collection was written off, else null
  "team_at_correction": false,    // true when a corrected attribution used the team as it is now, not at order time
  "links": [ { "id","model","reference","user_name","qty","status","reason" } ],   // reason: why a link was released
  "skipped": [ { "reference": "NC-INV-45", "user_name": "…", "reason": "self" } ] }
```

Skip reasons: `self` (the investor's own sale), `team` (her team's sale while the policy excludes it), `earlier_order`
(order created before the participation), `warehouse` (outside the terms' warehouses), `review` (attribution needs
review), `personal` (personal wallet purchase: open decision).

Link statuses: `reserved` → `eligible` → `settled`; `released` (order cancelled or returned before settlement);
`disputed` (returned after settlement: waits for the owner's decision, writes no money).

Settlement run JSON: `{ "id","run_no","reference","mode","cutoff","at","by","links": n,"pieces": n,
"principal": x,"profit": y,"positions": n }`. A link is paid once whatever the number of runs.


### 5.6 Notes for the clients (added after the UI teams' reports)

- A deposit request that was reassigned to another captain, cancelled out of his list or never his answers the plain
  error «طلب الإيداع غير موجود» (SQLSTATE `P0001`), not `NC409`: a captain must not learn anything about a request that
  is not his. The client re-reads the list on either.
- Captain notices about a correction use level `warning`. Captain notices carry no deposit id; they open the list.
- `captain_custody_log` filters by one kind; `invest_deposit` and `invest_deposit_reversal` are two kinds.
- Page sizes: the investor's deposits 20; the captain's deposits and the investor's positions 30; every admin list
  50. Pass `p_offset` for the next page.
- `invest_admin_campaign_save` on a campaign that is already open takes the full `p_data`; the product,
  quantities, prices, share limits and warehouses must be sent unchanged, since they are fixed once it opens.
- A basket is confirmed in the one system currency; every product's terms carry the same `currency`.
