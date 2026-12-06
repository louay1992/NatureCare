# Club admin controls: server contract

Migration: `supabase/migrations/20261202120000_club_admin_controls.sql`. Tests:
`tests/club-admin-controls.test.cjs` (real migration chain on PGlite).

Every function below is `security definer`, `search_path=''`, executable by `authenticated` only (revoked from
`public` and `anon`), and refuses anyone who is not a full admin (`public.is_admin()`) with `غير مسموح`. Errors are
raised as Postgres exceptions with an Arabic message; PostgREST returns them as `{ message }` with HTTP 400. The console
shows `error.message` as is.

All amounts are Syrian pounds (`numeric(14,2)`), all points are integers, all times are `timestamptz` (ISO strings in
JSON). Numeric columns can arrive as JSON strings (`"2500.00"`); parse with `Number()`.

## Idempotency (`p_operation`)

Writes that create or change something take `p_operation uuid`. Generate one with `crypto.randomUUID()` when the form
opens, and keep it for every retry of the same submit; make a new one after a success.

- First call: the write runs and its result is stored in `naturecare_private.club_admin_operations`.
- Same `p_operation` again (by the same admin, same function): nothing runs again; the stored result is returned with
  `"replayed": true`.
- Same `p_operation` from another admin or another function: `محاولة غير صالحة`.
- Missing `p_operation`: `محاولة غير صالحة`.

## Audit and notices

- Audit: every voucher insert or update, every points adjustment, every operation journal row and every
  `marketer_rewards` change is written to `public.commerce_audit_log` (`entity_kind` = table name, `actor_id` = admin).
- The marketer is told in her in-app notices (`naturecare_private.marketer_notices`, kind `points`, the same channel as
  every Club notice): voucher issued (`حصلتِ على قسيمة`), extended (`مُدّدت صلاحية قسيمتك`), cancelled
  (`أُلغيت قسيمة`), points adjusted (`تعديل على نقاطك`). Each notice includes the reason.

## 1. Manual vouchers

Manual vouchers are rows of the same table as goal vouchers (`naturecare_private.marketer_goal_vouchers`) with
`source = 'manual'`, `goal_id = null` and a mandatory `reason`. The marketer app lists them in «قسائمي» through
`marketer_programme().vouchers`, and she redeems them with the same `marketer_redeem_goal_voucher(p_voucher, p_order)`:

- `fixed`: credited once to her earnings ledger (`admin_reward`, dedupe key `goal-voucher:<id>`, statement text
  `قسيمة · <title> · <code>`).
- `percent`: a share of the marketer price of one of her delivered orders placed after the issue and before the
  expiry; capped by `cap` when there is one; refused below `min_order`
  (`قيمة الطلب أقل من الحد الأدنى للقسيمة (N ل.س)`).
- Cancelled vouchers are refused (`أُلغيت هذه القسيمة`). Goal vouchers keep their goal re-check; manual vouchers
  have none.

Voucher status (derived, never stored): `active`, `used`, `expired` (active and past `expires_at`), `cancelled`.

### `admin_club_issue_vouchers`

```
admin_club_issue_vouchers(
  p_marketers uuid[],        -- membership ids (marketer_memberships.id); duplicates are ignored
  p_kind text,               -- 'fixed' | 'percent'
  p_value numeric,           -- fixed: amount (> 0, 2 decimals); percent: 0.01..100
  p_cap numeric,             -- percent only, optional (null = no cap)
  p_min_order numeric,       -- percent only, optional: minimum marketer price of the order
  p_expires_at timestamptz,  -- between now + 1 hour and now + 730 days
  p_title text,              -- optional, up to 120 chars; default 'قسيمة من NatureCare'
  p_reason text,             -- required, 3..300 chars, shown to the marketer
  p_operation uuid,
  p_team uuid default null   -- optional: also every approved member of this team
) returns jsonb
```

Every target must be an approved membership. At most 500 marketers per call. All vouchers of one call share the same
title, value and expiry, and each gets its own code (`NC-XXXX-XXXX`).

```json
{ "issued": [ { "id": "6f1c…", "code": "NC-7A2F-19C4", "marketer_id": "0d3e…" },
              { "id": "a91b…", "code": "NC-0B44-E2D1", "marketer_id": "41aa…" } ],
  "count": 2 }
```

Errors: `اختاري نوع القسيمة: مبلغ ثابت أو نسبة من الطلب`, `أدخلي مبلغ القسيمة`,
`الحد الأعلى والحد الأدنى للطلب لقسيمة النسبة فقط`, `نسبة القسيمة بين 0.01 و100`,
`راجعي الحد الأعلى للقسيمة والحد الأدنى للطلب`, `تاريخ انتهاء القسيمة بين ساعة وسنتين من الآن`,
`عنوان القسيمة طويل`, `اكتبي سبب القسيمة (3 إلى 300 حرف)`, `اختاري مسوّقة واحدة على الأقل`,
`الحد 500 مسوّقة في العملية الواحدة`, `الفريق غير موجود`, `بعض المسوّقات المختارات غير موجودات أو غير مفعّلات`.

### `admin_club_voucher_action`

```
admin_club_voucher_action(
  p_voucher uuid,
  p_action text,             -- 'cancel' | 'extend'
  p_expires_at timestamptz,  -- extend only: later than the current expiry, after now + 1 hour, within 730 days
  p_reason text,             -- cancel: required (3..300); extend: optional (3..300 when given)
  p_operation uuid
) returns jsonb
```

Works on goal and manual vouchers. `extend` also revives an expired voucher that was never used. A used or cancelled
voucher cannot change.

```json
{ "voucher": { "id": "6f1c…", "code": "NC-7A2F-19C4", "source": "manual", "goal_id": null, "goal": null,
  "title": "هدية العيد", "reason": "تميز الأداء", "kind": "fixed", "value": 2500, "cap": null, "min_order": null,
  "issued_at": "2026-12-02T10:00:00+00:00", "expires_at": "2026-12-22T10:00:00+00:00",
  "state": "cancelled", "status": "cancelled", "cancelled_at": "2026-12-02T11:00:00+00:00",
  "cancel_reason": "أُصدرت بالخطأ", "used_at": null, "order_id": null, "order_no": null, "amount": null,
  "member_id": "0d3e…", "marketer": "Rana Haddad", "phone": "0900000302", "team_id": "…", "team": "Team Alpha",
  "issued_by": "…admin auth id…", "cancelled_by": "…admin auth id…" } }
```

Errors: `إجراء غير صالح`, `القسيمة غير موجودة`, `استُخدمت القسيمة؛ لا يمكن تعديلها`, `القسيمة ملغاة من قبل`,
`السبب بين 3 و300 حرف`, `اكتبي سبب الإلغاء`,
`اختاري تاريخاً بعد الصلاحية الحالية وبعد ساعة من الآن، وخلال سنتين`.

## 2. Manual points adjustment

### `admin_club_adjust_points`

```
admin_club_adjust_points(
  p_marketer uuid,           -- membership id, approved or suspended
  p_points integer,          -- non-zero, |p_points| <= 1,000,000; + adds, - deducts
  p_reason text,             -- required, 3..300 chars, shown to the marketer
  p_expires_at timestamptz,  -- additions only, optional: between now + 1 day and now + 5 years
  p_operation uuid
) returns jsonb
```

- **Addition**: a points lot of its own (`marketer_point_lots.source = 'adjustment'`). It expires at `p_expires_at`, or
  after the programme validity (`marketer_programme_settings.validity_days`, no expiry when that is empty). It counts
  in `available`, expiry reminders, redemptions (soonest expiry first) and debt settlement exactly like earned points.
  An outstanding points debt is paid from it first, as with a delivered order.
- **Deduction**: taken at once from available lots, soonest expiry first (`applied` always equals `-points`). Any
  outstanding points debt from returns is settled first (as before a redemption); then, if `-p_points` is more than
  her available balance, the call is **refused** and nothing changes. Her lots are locked (`FOR UPDATE`, plus the
  marketer lock every points writer takes) so a concurrent redemption cannot spend the points between the check and
  the deduction. Deducting exactly the available balance is allowed (she ends at 0).
- Adjustments **never create a points debt**: `debt_added` is always `0` (kept in the output for compatibility).
  Return debts behave exactly as before.
- **Tier**: adjustments count in tier progress. `level_points` = points of delivered, not reversed orders earned in
  the last `level_days` days + the sum of all adjustments made in the same window (additions raise it, deductions
  lower it), never below `0`. The same value drives `marketer_programme().level_points` (her tier and progress in the
  app), `admin_club_members().rows[].tier/level_points` and `admin_club_member().summary.level_points/tier/next_tier`.

```json
{ "adjustment_id": "c2a0…", "points": -40, "expires_at": null, "applied": 40, "debt_added": 0,
  "available": 80, "debt": 0 }
```

Errors: `أدخلي عدد نقاط غير صفري حتى مليون`, `اكتبي سبب التعديل (3 إلى 300 حرف)`,
`تاريخ الانتهاء للنقاط المضافة فقط`, `تاريخ انتهاء النقاط بين يوم وخمس سنوات من الآن`, `المسوّقة غير موجودة`, and
the overdraft refusal with the real numbers in Latin digits (like every number the apps and console show), for example
`لا يمكن خصم 120 نقطة: الرصيد المتاح 80 نقطة فقط.` (the console can show the balance from the members list before
submitting).

The marketer sees adjustments in `marketer_programme().point_adjustments` (newest first, up to 100):

```json
[ { "id": "c2a0…", "points": 100, "reason": "تعويض نقاط طلب", "created_at": "…", "expires_at": "…",
    "remaining": 100, "applied": 0, "debt_added": 0 } ]
```

## 3. Member ledger

### `admin_club_member(p_marketer uuid) returns jsonb`

```json
{ "member": { "id": "0d3e…", "name": "Mira Saleh", "phone": "0900000301", "status": "approved",
              "team_id": "…", "team": "Team Alpha" },
  "summary": {
    "available": 120,        "reserved": 40,       "earned": 310,       "reversed": 10,
    "redeemed": 150,         "expired": 20,        "expiring_30": 35,   "next_expiry": "2026-12-20T…",
    "adjusted_in": 150,      "adjusted_out": 30,   "debt": 0,           "expected": 25,
    "vouchers_active": 1,    "vouchers_credited": 2500,
    "level_days": 30,        "level_points": 90,
    "tier": { "id": 1, "title": "بداية", "threshold": 0 },
    "next_tier": { "id": 2, "title": "متألقة", "threshold": 500, "gap": 410 } },
  "vouchers": [ /* every voucher of hers, newest first, same shape as admin_club_voucher_action().voucher */ ],
  "history": [
    { "at": "…", "kind": "adjustment", "points": -30, "amount": null, "title": "خصم نقاط من الإدارة",
      "reason": "تصحيح خطأ إدخال", "ref": "c2a0…", "order_no": null },
    { "at": "…", "kind": "earned", "points": 10, "amount": null, "title": "نقاط طلب #1043",
      "reason": null, "ref": "<order id>", "order_no": 1043 } ] }
```

Summary fields: `available` usable now; `reserved` held by pending claims; `earned` from delivered orders (not
reversed); `reversed` from returned orders; `redeemed` spent on fulfilled claims; `expired` unused points past their
expiry; `adjusted_in` / `adjusted_out` admin additions and deductions; `debt` outstanding points debt; `expected` points
of her orders still on their way; `tier`/`next_tier` from `level_points` (delivered sales plus admin adjustments in
the last `level_days` days, never below 0; `next_tier.gap` = its threshold − `level_points`; `next_tier` is null at the
top tier).

History: newest first, up to 500 rows. `points` is signed (+ adds to her balance, − takes from it); `amount` is money
(voucher value or credit). Kinds:

| kind | points | amount | ref |
| --- | --- | --- | --- |
| `earned` | + order points without campaign bonus | | order id |
| `campaign` | + campaign bonus of that order (title names the campaigns) | | order id |
| `reversed` | − points of a returned order | | order id |
| `expired` | − unused points of an expired lot | | order or adjustment id |
| `adjustment` | ± admin adjustment (reason) | | adjustment id |
| `redeemed` | − claim cost | | claim id |
| `released` | + cost of a rejected claim | | claim id |
| `voucher_issued` | | fixed value (null for percent) | voucher id |
| `voucher_used` | | credited amount (`order_no` for percent) | voucher id |
| `voucher_extended` | | | voucher id |
| `voucher_cancelled` | | | voucher id |
| `voucher_expired` | | | voucher id |

Errors: `المسوّقة غير موجودة`.

## 4. Members list

### `admin_club_members(p_query text default null, p_team uuid default null, p_offset int default 0, p_limit int default 50) returns jsonb`

Approved and suspended memberships, ordered by name. `p_query` matches the name or the team name (case-insensitive,
substring, `%` and `_` are literal) or, with 3 or more digits, the phone digits. `p_limit` 1..200.

```json
{ "total": 3, "offset": 0, "limit": 50,
  "rows": [ { "id": "0d3e…", "name": "Mira Saleh", "phone": "0900000301", "status": "approved",
              "team_id": "…", "team": "Team Alpha", "available": 120, "debt": 0,
              "tier": { "id": 1, "title": "بداية", "threshold": 0 }, "level_points": 90,
              "active_vouchers": 1, "last_activity": "2026-12-02T10:00:00+00:00" } ] }
```

`last_activity` is the latest of: points earned, claim, voucher issued/used/cancelled, adjustment (null when none).

Errors: `حدود الصفحة غير صالحة`, `نص البحث طويل`.

## 5. Vouchers list

### `admin_club_vouchers(p_query text default null, p_status text default null, p_source text default null, p_offset int default 0, p_limit int default 50) returns jsonb`

`p_query` matches the code, the marketer name or the voucher title. A query that is a phone (digits, with spaces
and `+ - ( ) .` at most, 3+ digits) also matches the marketer phone; a code such as `NC-0003-01AB` never does
(20261206130000). `p_status`:
`active` | `used` | `expired` | `cancelled`. `p_source`: `goal` | `manual`. Newest first. `total` counts the filtered
rows; `metrics` follow `p_query` and `p_source` but not `p_status`, so they can label the status chips.

```json
{ "total": 12, "offset": 0, "limit": 50,
  "metrics": { "issued": 30, "active": 12, "used": 10, "expired": 5, "cancelled": 3,
               "credited": 42500, "outstanding_fixed": 15000, "manual": 9, "goal": 21 },
  "rows": [ /* same shape as admin_club_voucher_action().voucher */ ] }
```

`credited` is money already paid by used vouchers; `outstanding_fixed` is the value of active fixed vouchers.

Errors: `حدود الصفحة غير صالحة`, `حالة القسيمة غير صالحة`, `مصدر القسيمة غير صالح`, `نص البحث طويل`.

## 6. Store offers

New `public.marketer_rewards` columns (the console keeps writing offers with its direct table upsert; RLS admin-only,
audited):

- `sort_order int`: store order (ascending). New offers go last automatically (leave it out of the upsert); the
  existing offers were numbered by points. Upserts that leave it out keep the current value.
- `badge text null`: `featured` | `new` | `limited` (anything else is refused by a check constraint).
- `archived_at timestamptz null`: archived offers are off (`active = false`) and never appear in the marketer store or
  as her target. Setting `archived_at` switches the offer off; setting `active = true` on an archived offer unarchives
  it.

`marketer_programme().rewards` now lists active, unarchived offers in `sort_order` (then points, id) and includes
`sort_order` and `badge`.

### `admin_club_reorder_rewards(p_ids uuid[]) returns jsonb`

The listed offers take the first places in the given order; every other offer follows in its current order. All
offers are renumbered 10, 20, 30… Returns `[{ "id": "…", "sort_order": 10 }, …]` for every offer. Naturally
idempotent (no operation id).

Errors: `رتّبي عرضاً واحداً على الأقل`, `قائمة الترتيب فيها تكرار أو عنصر فارغ`, `بعض العروض غير موجودة`.

### `admin_club_duplicate_reward(p_id uuid, p_operation uuid) returns jsonb`

Copies an offer (name + ` (نسخة)`, off, not archived) right after the original. Returns
`{ "reward": { …the new marketer_rewards row… } }`.

Errors: `العرض غير موجود`, `محاولة غير صالحة`.

### `admin_club_archive_reward(p_id uuid, p_archived boolean) returns jsonb`

`true` archives (switches it off and clears it from marketers' targets); `false` unarchives and leaves it off until
the admin publishes it. Returns `{ "reward": { … } }`. Naturally idempotent.

Errors: `إجراء غير صالح`, `العرض غير موجود`.

## 7. Club overview numbers (`admin_marketer_programme()`)

`admin_marketer_programme()` keeps its shape (`claims` still capped at 200, `vouchers` at 300, the existing
`metrics` keys unchanged). New keys in `metrics`:

```json
{ "metrics": { "earned": 0, "available": 0, "reserved": 0, "redeemed": 0, "cost": 0, "late": 0,
    "club_started_at": "2026-09-03T08:12:00+00:00",
    "redeemed_30d": 1840,
    "redeemed_prev_30d": null,
    "claims_by_stage": { "pending": 214, "preparing": 3, "with_captain": 1, "fulfilled": 57, "rejected": 9 } },
  "voucher_metrics": { "issued": 21, "active": 12, "used": 5, "expired": 3, "cancelled": 1,
    "credited": 42500, "outstanding_fixed": 15000, "manual": 0, "goal": 21 } }
```

- `club_started_at`: the earliest club activity, the first points lot (`earned_at`) or claim (`created_at`); null when
  the club has none.
- `redeemed_30d`: points of fulfilled claims whose fulfilment time (`decided_at`) is in `[now − 30 days, now)`.
- `redeemed_prev_30d`: the same for `[now − 60 days, now − 30 days)`. It is **null** when that window starts before
  `club_started_at` (or the club has no activity), so the UI shows «—» instead of a fake 0.
- `claims_by_stage`: counts of every claim by fulfilment stage, all five keys always present, not limited to the 200
  claims in `claims`.
- `voucher_metrics` now counts goal vouchers only and has exactly the shape and numbers of
  `admin_club_vouchers(null, null, 'goal', …).metrics` (one shared server function), adding `cancelled`,
  `outstanding_fixed`, `manual` (always 0 here) and `goal`. Before manual vouchers existed every voucher was a goal
  voucher, so the old keys keep their meaning.

## Marketer-side changes (installed apps keep working)

- `marketer_programme()` gains `club_admin_schema: 1`, `point_adjustments`, ordered `rewards`, and `level_points`
  that includes admin adjustments in the level window (never below 0).
- Vouchers gain `source`, `reason`, `min_order`, `cancelled_at`, `cancel_reason`; `goal_id` may be null; `state` and
  `status` may be `cancelled`. Staff ids and operation ids are never sent to the marketer.
- The marketer app (`apps/marketer`) reads all of this: cancelled badge, reason line, uncapped percent and minimum
  order, and adjustments in the points history (filter «تعديلات الإدارة»).
