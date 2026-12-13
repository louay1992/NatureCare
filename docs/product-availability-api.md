# Product availability — server contract (migration `20261213100000_product_availability.sql`)

Plan and owner decisions (Arabic): `docs/product-availability-plan.ar.md`. This file lists the RPCs the console, the
marketer app and the captain app call. All return `jsonb`; errors are Arabic messages.

## Shared vocabulary

A **line** (one product, one quantity, one destination) has `state`:

| state | meaning | marketer copy (owner's wording) |
| --- | --- | --- |
| `immediate` | the destination's warehouse covers the quantity | «متاح للطلب في [المحافظة]» |
| `on_request` | short locally; a source covers the shortage (see `route`) | see below |
| `unavailable` | no near source covers it | «[المنتج] غير متوفر حاليًا في [المحافظة]، ولا يُتوقع توفّره قريبًا» + «عرض البدائل» «إزالة من السلة» «نبّهيني عند التوفّر» |
| `blocked` | the console's manual «نفد المخزون» / «غير متاح للطلب حاليًا» (`decision`) | no new order; «نبّهيني» |
| `needs_area` | the governorate's areas disagree; `areas: [{id,name,state}]` | «اختاري المنطقة لإكمال التحقق» |
| `no_coverage` | no local coverage. Ordinary orders can await assignment without confirming stock. Do not suggest an alternative or hold wallet funds | — |
| `hidden` | not for sale (stopped, unpublished, archived) | — |

`on_request` carries `route`, `short` (pieces missing), `local_free` (pieces available now, partial lines only), `eta`:

- `route: 'direct_main'` (Damascus, the direct-supply governorate): `direct_hours` (48). Copy: «غير متوفر حاليًا عند كابتن
  المنطقة، يتوفر خلال 48 ساعة». The captain collects it from the main warehouse.
- `route: 'direct_peer'`: same copy; another Damascus captain has it.
- `route: 'shipping'` (other governorates): `in_transit`, `eta_basis` (`lead` | `transit`), `lead_days` or `transit_hours`.
  Copy: «[المنتج] غير متوفر حاليًا في [المحافظة]، لكنه متوفر في المستودع الرئيسي. فيكِ تأكدي الطلب وتنتظري التوريد» +
  «يتوفر خلال [lead_days] أيام»; with `in_transit`: «الكمية في الطريق، تتوفر خلال [transit_hours] ساعة».
  Actions: «تأكيد الطلب بانتظار التوريد» and «عرض البدائل».

## Marketer app

- `marketer_availability_catalogue()` → `{checked_at, products: {<product_id>: label}, multi_provinces: [province_id]}`.
  A `label` has no quantities: `{mode:'auto'|'manual', state:'available'|'out'|'soon'|'unavailable'|'provinces',
  provinces?:[{id,name,coverage?,areas?:[{id,name}]}], on_request?:bool, blocked?:bool, visibility?:'show'|'hide',
  label?:string, soon?:bool, eta_date?, eta_source?}`. `visibility:'hide'` means the card is hidden in the catalogue.
  Areas appear only for a governorate several warehouses serve; the card then reads «متاح في محافظة دمشق في المناطق…»
  with the list.
- `marketer_availability_check(p_province uuid, p_area uuid|null, p_items jsonb[{product_id,qty}])` →
  `{checked_at, province_id, province_name, area_id, area_name, lead_days, transit_hours, items:[line]}`. Call it when
  the governorate is chosen, again when the area, an address or a quantity changes, and before the final send.
- `marketer_province_availability(p_province)` → `{province_id, province_name, products: {<id>: {scope:'all'} |
  {scope:'areas', areas:[{id,name}]}}}`: the category filter «المتوفر في محافظة…» (no figures).
- `marketer_watch_availability(p_product, p_province, p_area|null, p_qty)` → `{state, watch_id?, inquiry_id?, line}`.
  `state:'immediate'` saves nothing (order now). For `unavailable`/`blocked`/`no_coverage` it also opens an
  availability inquiry to the console. Twice is one wish.
- `marketer_unwatch_availability(p_watch)` → boolean. `marketer_availability_watches()` → list with `inquiry`
  `{status, answer_kind:'not_before'|'within'|'available', answer_text}`.
- **Submitting:** every sales RPC re-checks. To wait, add `wait` to the item: `{product_id, qty, profit, wait:
  {province_id, area_id, qty, short, hours}}`. Supply the observed shortage and the quoted time in hours.
  A larger shortage or longer lead time requires renewed consent. Legacy destination/quantity objects remain
  accepted. A bare boolean is ambiguous and rejected. The administration asks the marketer to approve a wait.
  A blocked or short extra unit in a priced gift/offer raises `availability_benefit` before consuming a voucher.
  A refusal is an error with `hint = 'availability'` and `details` = JSON
  array of public lines, each with `reason` `needs_consent` | `consent_changed` when the line is `on_request`. Keep the
  cart and the customer; show the problem beside the line. A replayed request returns its original order.
- **Notices:** `marketer_notices.kind = 'product'` with `product_id` and `province_id` (in `marketer_activity()` and
  `marketer_notice_history`). Push url: `/marketer.html?product=<id>&province=<id>`. Open the product and re-check.
  Waiting shipped orders also get an `order` notice «طلب الانتظار في الطريق» when the transfer is dispatched; a covered
  wait gets the existing «توفّر مخزون طلبك» (show «تم تأكيد توفّر المنتجات»).

## Console

- `admin_product_stock_scan(p_product)` → `{checked_at, figures, main_id, warehouses:[{id,name,is_main,province_name,
  captains,areas,linked,record:'stock'|'none',on_hand,reserved,committed,claims,net,incoming}], provinces:[{id,name,
  areas_total,areas_covered,multi,units,warehouses:[{id,name,net,captains,areas,shared_with}]}], transit:[{transfer_no,
  destination,captain,remaining,dispatched_at,eta}], suggestion:{state,provinces,on_request,text}, fingerprint}`.
  `figures:false` (no stock read access) drops every quantity. `record:'none'` = never counted (not zero); `linked:false`
  = serves no area. A failed call = «تعذّر قراءة الرصيد» with retry.
- `admin_product_availability(p_product)` → `{decision, label (the marketer preview), demand:{watchers,
  watchers_by_province:[{name,marketers}], waiting_orders, waiting_units, open_inquiries}, multi_provinces, events,
  can_edit}`.
- `admin_save_product_availability(p_product, p_revision, p_data)` with `p_data = {mode, state, soon_line,
  blocked_visibility, label_text, eta_date, eta_source, internal_note, provinces:[id], areas:[id], scan}`. Areas only in
  a selected governorate that several warehouses serve. `p_revision` = `decision.revision` (conflict → «حُفظ قرار أحدث»).
- `admin_availability_overview()` → `{<product_id>: label + {demand}}` for the catalogue list column and filter.
- `admin_availability_inquiries(p_status 'open'|'answered'|'all')`, `admin_answer_availability_inquiry(p_ids uuid[],
  p_kind 'not_before'|'within'|'available', p_text)`.
- `admin_wait_supply_drafts()` → groups `{route:'shipping'|'direct', warehouse_id, warehouse_name, captain_id,
  captain_name, captain_phone, source_id, source_name, province_name, areas, oldest, items:[{product_id,name,barcode,
  route,source_captain?,waiting,covered,qty,orders:[{order_no,marketer,qty,since}]}]}`. The section «طلبات انتظار
  المنتجات»: shipping groups become a transfer with `stock_transfer_action(id, request, 0, 'create', {source_id,
  captain_id, items:[{product_id,qty}], note})`, PDF and WhatsApp for the shipping officer; direct groups are a pickup
  list for the captain (collect from the main warehouse / take from captain X, or hand the order to him). Kept apart
  from the captain's own `supply_requests`.
- Settings in `commerce_settings`: `stock_lead_days` (first field: what the marketer sees when she waits),
  `stock_transit_hours` (second field: after the shipping officer confirms), `direct_supply_hours` (48),
  `direct_supply_provinces`, `availability_gate` (the owner's switch).

## Captain app

- `captain_wait_supply()` → the same groups for his own orders: what to collect from the main warehouse, or take from
  captain X (`source_captain {name, phone}`), with the waiting orders. The existing holds (`captain_stock_holds`) keep
  marking the order; a covered wait clears through the existing flow.
- `admin_availability_settings()` → `{stock_lead_days, stock_transit_hours, direct_supply_hours, availability_gate,
  direct_supply_provinces:[{id,name}], provinces:[{id,name}]}`; `admin_save_availability_settings(p_data)` with the same
  keys (`direct_supply_provinces` as ids). Section access `stock`.
