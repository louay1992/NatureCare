const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const reviewedMigrations = [
  ['20261204120000_ads_funding.sql', 'eb6d0cd6fa86f10b6e69cac097f6b2cdff4e2e2a541bb90a949d6b7e132986c4'],
  ['20261204120100_ads_creative_storage.sql', 'ae8d694c69f026abd661d06444a06f00d1411aac67122a46590bad8fc4188336'],
  ['20261204120200_ads_wallet_statement.sql', 'c0d34f834870727fae8fb6ef650a7f30d249639f111c433e7b3720e7ba6c0a0a'],
  ['20261204120300_ads_order_attribution.sql', '0c400d3cec15ab3a5ed877fd5ffe547b2264ff8e94c2b49e9fb10518ff4f83f7'],
  ['20261204120400_ads_meta_connect.sql', '84c0df50970a81b738b11fa7e1c9c254515b3f4f71debf2a7b514626f3cc5ad4'],
  ['20261204120500_ads_ad_accounts.sql', 'dafdea389c9296e4f0f042adc7495d18694be7708ca716fd0bc6703133188f2a'],
];
const adsFiles = reviewedMigrations.map(([file]) => file);
const laterAdsMigrations = [
  '20261204140000_ads_instant_funding.sql', '20261205010000_ads_instant_corrections.sql', '20261205020000_ads_partner_funding.sql',
  '20261205130000_ads_partner_rejoin.sql',
  // Ad notices that open their campaign and offer (notification-centre audit, 6 December 2026).
  '20261206170000_marketer_notice_destinations.sql',
];
// Applied to the preview project only; production receives it with the owner's approval of the official release
// (Facebook app consent, 5 December 2026). It took 20261205040000 because the agent's migration owns 20261205030000.
const heldAdsMigrations = ['20261205040000_ads_meta_app_connect.sql'];
// Migrations production already recorded under their own number. A number in this list is never given to another
// migration, and the file keeps its exact text (production's journal holds it).
const pinnedMigrations = [
  // The NatureCare agent in the console, phase A (#175).
  ['20261205030000_admin_ai_preview.sql', '06c5efdb3d092d1b6043f2633024d4d69bc136e3382bd89649da5fb51d94aadb'],
];
const ownerAccessFiles = [
  '20261204120600_owner_business_access.sql',
  '20261204120700_owner_scoped_console_invites.sql',
];
const consolePermissionFiles = [
  '20261206060000_console_section_access.sql',
  '20261206060001_console_section_data.sql',
  '20261206060002_console_section_shared_access.sql',
];
// Reporting releases require both the installed console permissions and live Ads tables.
// They do not belong to the historical Ads/owner-access baseline rehearsal. A migration that builds on one of them
// (the supervisor's team deputy and read model build on the delivered exchanges) follows it here.
const laterConsoleFiles = ['20261211030000_product_profitability.sql', '20261213013000_wheel_profitability.sql', '20261213100000_product_availability.sql', '20261213100500_availability_trigger_privileges.sql', '20261213101000_delivered_exchanges.sql', '20261214010000_availability_commitments.sql',
  '20261214020300_supervisor_sale_team_deputy.sql', '20261214020400_supervisor_read_model.sql',
  '20261214020700_supervisor_review_orders.sql', '20261214020800_supervisor_team_challenge.sql',
  '20261214020900_supervisor_review_my_sales.sql', '20261214021100_supervisor_sale_catalog.sql',
  '20261214021200_supervisor_sale_team_revision.sql', '20261214021300_supervisor_earnings_split.sql',
  '20261214021400_supervisor_statement.sql', '20261214021500_supervisor_deputy_flow.sql',
  '20261214021600_team_deputy_console_split.sql', '20261214021700_supervisor_sale_availability.sql',
  '20261214021800_deputy_space_periods.sql', '20261214021900_supervisor_profit_change.sql',
  '20261214022000_console_leadership.sql', '20261214022100_supervisor_reminders.sql', '20261214022200_leadership_relink_review.sql',
  '20261214022300_supervisor_follow_up_guard.sql', '20261214022400_leadership_decision_replay.sql',
  '20261214022500_supervisor_follow_up_replay.sql', '20261214022600_supervisor_deputy_binding.sql',
  '20261214022700_supervisor_member_binding.sql',
  '20261214022800_supervisor_transfer_binding.sql',
  '20261214022900_supervisor_reward_binding.sql', '20261214023100_supervisor_sale_priced_lines.sql',
  '20261214023300_supervisor_goal_orders.sql', '20261214023400_supervisor_points.sql', '20261214023500_supervisor_share_credited.sql',
  '20261215230000_plus_design_studio.sql'];
const migrationDirectory = path.join(__dirname, '../supabase/migrations');
// The notice lookup depends on the later delivered_exchanges schema.
laterConsoleFiles.push('20261214011000_captain_exchange_notices.sql');
// Sales titles depend on console grants and supervisor assignments.
laterConsoleFiles.push('20261218010000_sales_identity.sql','20261218010100_team_transfer.sql','20261218020000_verified_membership.sql');
laterConsoleFiles.push('20261218021500_marketer_transfer.sql');
// Transition access reads both transfer ledgers, which are absent from historical release rehearsals.
laterConsoleFiles.push('20261218170000_transition_access.sql');
// The shared supervisor storefront extends the availability, exchange and club schemas above.
// The historical pre-Ads rehearsal predates them. Full deployments still include every file.
laterConsoleFiles.push(
  '20261214100000_supervisor_storefront_catalog.sql',
  '20261214100100_supervisor_storefront_availability.sql',
  '20261214100200_supervisor_reward_voucher_owner.sql',
  '20261214101000_supervisor_personal_orders.sql',
  '20261214101100_supervisor_personal_pricing.sql',
  '20261214101200_supervisor_personal_exchanges.sql',
  '20261214101300_supervisor_order_updates.sql',
  '20261214102000_supervisor_storefront_account.sql',
  '20261214102050_supervisor_bonus_points.sql',
  '20261214102100_supervisor_storefront_club.sql',
  '20261214102200_supervisor_storefront_notices.sql',
  '20261214102300_supervisor_storefront_push.sql',
  '20261214102400_supervisor_store_vouchers.sql',
  '20261214102600_supervisor_campaigns.sql',
  '20261214102700_supervisor_installations.sql',
  '20261214103000_supervisor_team_pricing.sql',
  '20261214104000_supervisor_wheel_participation.sql',
  '20261214104100_supervisor_reward_redemption.sql',
  '20261214104200_supervisor_wheel_standings.sql',
  '20261214105000_supervisor_monthly_activity.sql',
  '20261214110000_supervisor_phone_change.sql',
  '20261214110500_supervisor_balance_context.sql',
  '20261214111000_supervisor_company_goal_progress.sql',
  '20261214112000_supervisor_company_goal_vouchers.sql',
  '20261214112100_supervisor_company_voucher_admin.sql',
  '20261214113000_supervisor_company_goal_prizes.sql',
  '20261214114000_supervisor_company_goal_issuance.sql',
  '20261214115000_supervisor_company_goals.sql',
  '20261214115900_supervisor_company_goal_reports.sql',
  '20261214120000_supervisor_pricing_book.sql',
  '20261214121000_supervisor_price_plan.sql',
  '20261214122000_supervisor_pinned_amounts.sql',
  '20261214123000_supervisor_whole_team_prices.sql',
  '20261215021000_supervisor_team_workspace.sql',
  '20261215021100_team_chat_context.sql',
  '20261215021200_team_announcements.sql',
  '20261215021300_team_report.sql',
  '20261215021400_team_member_views.sql',
  '20261215021500_team_follow_open.sql',
  '20261215021600_team_statement_filter.sql',
  '20261215031000_supervisor_web_push.sql',
  '20261215160000_staff_contact_and_referrals.sql',
  '20261215160100_staff_supervisor_phone_compat.sql',
  // «معرض الزبائن» builds on the notice destinations (20261206170000) and the supervisor bell (20261215021000).
  '20261215170000_customer_showcase.sql',
  // Telecom depends on the owner, broker isolation and supervisor statement contracts.
  // Keep the pre-Ads and pre-owner rehearsals on their original schema.
  '20261215200000_telecom_ledger.sql',
  '20261215200100_telecom_access.sql',
  '20261215200300_telecom_statements.sql',
  '20261215200400_telecom_dispatch.sql',
  '20261215200500_telecom_auto_pricing.sql',
  // Pins and photos extend the showcase draft (20261215170000).
  '20261215210000_showcase_pins_photos.sql',
  '20261215220000_telecom_console_controls.sql',
  // Her offers extend the showcase draft and review (20261215210000).
  '20261216000000_showcase_offers.sql',
  // Her routines extend the showcase draft (20261216000000).
  '20261216010000_showcase_routines.sql',
  '20261216040000_telecom_confirmed_cost.sql',
  // Both billing routes depend on the complete telecom chain, absent at Meta consent.
  '20261216110000_telecom_postpaid.sql',
  '20261216173000_telecom_fast_confirmation.sql',
  '20261217010000_captain_telecom.sql',
  // A supervisor reads her team's showcases (20261216050000).
  '20261216050000_team_showcases.sql',
  // A guest reads a seller's published showcase (20261216080000).
  '20261216080000_customer_store_read.sql',
  // The margin's customer impact counts only published, active showcases (20261216090000).
  '20261216090000_published_price_impact.sql',
  // A guest reads a supervisor's store too, without her session (20261216100000).
  '20261216100000_supervisor_store_guest_read.sql',
  // The customer's link to one store, her server cart and her welcome entry (20261216120000).
  '20261216120000_customer_link_cart.sql',
  // The customer's quote, in her seller's context at the published profit (20261216130000).
  '20261216130000_customer_quote.sql',
  // The customer's order, written as her seller's own, once per attempt (20261216140000).
  '20261216140000_customer_submit.sql',
  // Her published offers on customer orders, out of her profit (20261216150000).
  '20261216150000_customer_seller_offers.sql',
  // Where a customer's order can go, and no quote for an area nobody serves (20261216160000).
  '20261216160000_customer_places.sql',
  // A new customer from the seller's link is announced to the seller and her supervisor (20261216170000).
  '20261216170000_customer_link_notices.sql',
  // The console's orders show and filter the customer app's orders (20261217120000; reads the customer's account).
  '20261217120000_console_order_channel.sql',
  // The customers' own cart thresholds, last in the customer quote (20261217130000; wraps the customer quote chain).
  '20261217130000_customer_thresholds.sql',
  // NatureCare's other offers named in the customer store, and free delivery in her quote (20261217140000; wraps the
  // store card and the customer quote after the thresholds).
  '20261217140000_customer_company_offers.sql',
  // A seller's gift stays within her profit on the paid pieces (20261217150000; replaces showcase_offer_checks).
  '20261217150000_showcase_gift_within_profit.sql',
  // «يظهر في تطبيق الزبون»: the console keeps an offer out of the customer app (20261217160000; wraps offer_covers,
  // combo_offers, offer_json and storefront_catalog).
  '20261217160000_customer_app_offer_option.sql',
  // No offer of a seller's leaves her below zero: 1+1 to 3+1 as the gift (20261217170000; replaces showcase_offer_checks).
  '20261217170000_showcase_free_within_profit.sql',
  // Product-specific marketer tiers require console permissions and the complete catalogue and offer chain.
  '20261217021000_marketer_margin_tiers.sql',
  '20261231053000_customer_profit_bands.sql',
  '20261219001000_seller_price_guidance.sql',
  '20261219133000_gallery_pricing_plans.sql',
  // The pin migration alters both sellers’ profit tables and shares the gallery receipt.
  '20261219211000_guided_customer_pricing.sql',
  '20261217030000_catalogue_gallery_covers.sql',
  // «طلباتي» and the order screen read the customer's orders (20261216140000) and her captain's follow-ups.
  '20261222120000_customer_orders.sql',
  // The console's reconciliation of one order reads the customer columns, the ledger and the custody of the chain.
  '20261222121000_order_reconciliation.sql',
  // The receipt's collection fee, the older full return, exchange and custody figures and the window rule (20261222195000).
  '20261222195000_order_money_followups.sql',
  // «أعد الطلب» prices one of her orders again through customer_quote_order (20261216130000) and reads it as «طلباتي» does.
  '20261222200000_customer_reorder.sql',
  // «أعد الطلب» after the reviewer's notes: a line above 99 pieces compared, and its totals, at the 99 a new order takes.
  '20261223090000_order_review_notes.sql',
  // The captain keeps his wage on a full return of an order whose delivery he did not collect (owner, 23 December 2026).
  '20261223100000_return_waived_wage.sql',
  '20261223233000_delivery_reply_resolution.sql',
  // Phase 4.2: what an attempt came to («العنوان مغلق»), the customer's note, and «أنا متاح الآن».
  '20261223235000_customer_available_now.sql',
  '20261223235500_followup_receipt_scope.sql',
  '20261223235800_express_settle_fixes.sql',
  '20261223235900_express_recipient_assignee.sql',
  '20261224001000_customer_store_sync.sql',
  '20261224002000_console_list_sync.sql',
);

// Keep the twelve migrations out of historical rehearsals. The live journal
// must match either side of the atomic performance and custody release.
const performanceFiles = [
  '20261215000000_admin_open_inquiry_count.sql',
  '20261215000100_stock_queue_aggregates.sql',
  '20261215000200_skip_covered_hold_rebuild.sql',
  '20261215000300_captain_payment_cursor.sql',
  '20261215000400_marketer_order_window.sql',
  '20261215000500_marketer_card_followups.sql',
  '20261215000600_history_order_marks.sql',
  '20261215000700_custody_export_page.sql',
  '20261215000800_captain_sale_confirmation.sql',
  '20261215000900_order_custody_posting_time.sql',
  '20261215001000_pickup_amount_text.sql',
  '20261215001100_pickup_receipt_recovery.sql',
];
laterConsoleFiles.push('20261216220000_campaign_automation.sql');
laterConsoleFiles.push(...performanceFiles);
laterConsoleFiles.push('20261219011000_catalogue_stability.sql');
// The set-based offer engine reads product_offers.customer_app (20261217160000), so it follows the later console files.
laterConsoleFiles.push('20261219140000_set_based_offers.sql');
// The rank snapshot patches the supervisor pricing book (20261214120000) and the catalogue stability ranking.
laterConsoleFiles.push('20261222100000_catalogue_rank_snapshot.sql');
// The price helpers replace offer_map (20261219140000) and the pricing book's helpers (20261214120000, 20261214122000).
laterConsoleFiles.push('20261222100500_catalogue_price_helpers.sql');
// Launch query plans depend on later offer and pickup definitions.
laterConsoleFiles.push('20261231093000_launch_query_plans.sql');
// The subset core replaces the seller catalogue layers of 20261219011000, 20261219140000 and 20261222100000.
laterConsoleFiles.push('20261222101000_catalogue_subset_core.sql');
// The change log adds columns to the change table of 20261222100000 and reads offer_cover_fams (20261222101000).
laterConsoleFiles.push('20261222102000_catalogue_change_log.sql');
// The sync reads the change log (20261222102000) and runs the subset layers (20261222101000).
laterConsoleFiles.push('20261222103000_catalogue_sync.sql');
// The labels lane wraps the sync core (20261222103000).
laterConsoleFiles.push('20261222103500_catalogue_labels.sql');
// The maintenance prunes the change log and the memos of 20261222100000 to 20261222103500 and runs the sync's pages.
laterConsoleFiles.push('20261222104000_catalogue_maintenance.sql');
// The cron schedules the night jobs of 20261222104000.
laterConsoleFiles.push('20261222104500_catalogue_cron.sql');
// The captain's scoped product history follows the catalogue rollout and is absent from earlier journals.
laterConsoleFiles.push('20261222183000_captain_product_history.sql');
// The wait answers' places patch the sync core (20261222103500) and what it reads (20261222103000).
laterConsoleFiles.push('20261223230000_catalogue_wait_cards.sql');
// A label left stale is always asked for: it patches the labels lane (20261222103500).
laterConsoleFiles.push('20261223230200_catalogue_label_requests.sql');
// One order of locks for the night jobs of 20261222104000 (it replaces their functions).
laterConsoleFiles.push('20261223230500_catalogue_night_locks.sql');
laterConsoleFiles.push('20261216190000_express_delivery.sql', '20261216200000_delivery_insights.sql');
// The first four can ship before Realtime. None of these ten belongs to the historical Ads baseline.
// A live journal may stop after any file, but cannot skip an earlier step in this rollout.
const rolloutFiles = [
  '20261219211500_plus_goal_progress_pages.sql',
  '20261219212408_studio_library.sql',
  '20261219230000_admin_access_guard.sql',
  '20261220003000_catalogue_ai_cutouts.sql',
  '20261220090000_captain_realtime_channels.sql',
  '20261220093000_marketer_access_revoked_push.sql',
  '20261220100000_live_signal_core.sql',
  '20261220100100_team_chat_realtime.sql',
  '20261220100200_seller_live_express.sql',
  '20261220100300_express_areas_next_change.sql',
];
laterConsoleFiles.push(...rolloutFiles);
// Independent lab migrations must not be replayed into the historical Ads or owner baseline.
laterConsoleFiles.push(
  '20261220235500_nature_ai_ledger.sql',
  '20261220235600_nature_ai_identity.sql',
  '20261220235700_nature_ai_lab.sql',
  '20261221002000_nature_ai_sales_review.sql',
  '20261221011500_nature_ai_followup.sql',
  '20261221023000_nature_ai_expansion.sql',
  '20261221120500_nature_ai_web.sql',
  '20261221135500_nature_ai_initiative.sql',
  '20261221135600_nature_ai_initiative_web.sql',
  '20261221234500_nature_ai_order_review.sql',
  '20261222110000_nature_ai_team_comparison.sql',
);
// Independent follow-up to the already released twelve. Keep the historical release boundary intact.
laterConsoleFiles.push('20261215020000_catalogue_image_previews.sql','20261215020100_admin_ai_usage_receipt.sql');
laterConsoleFiles.push('20261216210000_ads_page_access.sql');
// The customer's lost answer reads the attempts of 20261216140000_customer_submit.sql.
laterConsoleFiles.push('20261223231000_order_reconfirm.sql');
// The three guarded writes patch Express (20261216190000), the AI lab (20261220235700) and the custody rebuild.
laterConsoleFiles.push('20261223232000_safeupdate_three_functions.sql');
// The scale review of 23 December 2026 replaces reads of the exchanges, the supervisor's access and the catalogue subset;
// its other files stand alone, but every file after the catalogue rollout is outside the historical baseline.
laterConsoleFiles.push(
  '20261224010000_scale_reads.sql',
  '20261224011000_access_helper_plans.sql',
  '20261224012000_personal_order_access.sql',
  '20261224013000_scale_indexes.sql',
  '20261224014000_job_log_cleanup.sql',
  '20261224015000_service_health.sql',
  '20261224020000_ai_answer_cache.sql',
  '20261224021000_save_profit_scope.sql',
  '20261224022000_profit_report_range.sql',
  '20261224023000_order_export_pages.sql',
  '20261224024000_customer_store_subset.sql',
);
laterConsoleFiles.push('20261224030000_customer_store_quick.sql');
// Phase 4.2b: her request for the current attempt in the customer's order view, and the attempt's result in the
// seller's order list and live card.
laterConsoleFiles.push('20261224031000_customer_available_view.sql', '20261224032000_marketer_attempt_result.sql');
// The console's live sections build on the Realtime signal core and its switches (20261220100000, 20261220100100).
laterConsoleFiles.push('20261224040000_console_live_signals.sql');
// «closed» (the customer's phone off) read as an open order in the console's home bar and the two Nature AI readers.
laterConsoleFiles.push('20261224042000_closed_still_open.sql');
// Phase 4.3a: the customer's web push (off until the owner turns it on).
laterConsoleFiles.push('20261224050000_customer_push.sql');
// Phase 4.3b: the gate: nothing is offered or saved until the owner turns customer push on.
laterConsoleFiles.push('20261224050500_customer_push_available.sql');
laterConsoleFiles.push('20261225070000_telecom_funds.sql');
// The activity log asks who is calling once, not once per line; its answers stay.
laterConsoleFiles.push('20261225120000_audit_log_read.sql');
const sourceMigrationFiles = fs.readdirSync(migrationDirectory).filter(file => /^\d{14}_.+\.sql$/.test(file)).sort();
// TSA settlement depends on the later supervisor storefront and custody readers.
laterConsoleFiles.push('20261225140000_tsa_incoming.sql', '20261225141000_tsa_accounting.sql');
// The console's second live part builds on the first (20261224040000) and reads the leadership tables (20261214022000).
laterConsoleFiles.push('20261225220000_console_live_stock.sql');
laterConsoleFiles.push('20261225221000_supervisor_financial_deposit.sql');
const adsTables = [
  'ads_settings', 'ads_pages', 'ads_campaigns', 'ads_quotes', 'ads_campaign_events', 'ads_reports',
  'ads_receipts', 'ads_action_requests', 'ads_page_events', 'ads_order_attribution', 'ads_meta_attempts',
  'ads_ad_accounts', 'ads_ad_account_history', 'ads_launch_verifications',
];
// Confirming a transfer precedes settling the verified amount. Both follow supervisor eligibility.
laterConsoleFiles.push('20261226235741_tsa_transfer_report.sql');
laterConsoleFiles.push('20261226235742_tsa_received_amount.sql');
// One source for a customer's price, the synced pricing templates (hers and her team's), and the pricing of new products
// (its job stays off until the owner turns it on).
laterConsoleFiles.push('20261227000000_published_price_follow.sql', '20261227001000_seller_plan_library.sql',
  '20261227002000_team_pricing_library.sql', '20261227003000_seller_auto_pricing.sql', '20261227004000_showcase_collection_cover.sql');
// The Plus draw builds on supervisor notifications, personal checkout and vouchers.
laterConsoleFiles.push('20261230070000_plus_sales_draw.sql');
// The customer store's second version: the conversation, its lighter reads and the notification centre.
laterConsoleFiles.push('20261227100000_customer_chat.sql', '20261227101000_customer_guest_places.sql',
  '20261227102000_customer_store_light.sql', '20261227103000_customer_chat_notify.sql', '20261227104000_customer_cart_revision.sql',
  '20261227105000_customer_notices.sql', '20261227110000_customer_order_card_images.sql');
// The storefront studio depends on the later showcase tables, absent from the pre-Ads snapshot.
laterConsoleFiles.push('20261230030000_storefront_studio.sql');
// Owner-managed launch films follow the customer store rollout.
laterConsoleFiles.push('20261227120000_managed_intros.sql');
laterConsoleFiles.push('20261227233000_tsa_live_verification.sql');
// These recovery operations need the complete settlement and transfer schema.
laterConsoleFiles.push('20261231092000_seller_submission_result.sql', '20261231092100_financial_replays.sql',
  '20261231092200_preserve_pickup_notifications.sql',
  '20261231092300_stock_delivery_replays.sql', '20261231092400_plus_replays.sql',
  '20261231092500_provider_replays.sql', '20261231092600_financial_receipt_lookup.sql');
// The address book extends the existing customer order functions, after storefront V2.
laterConsoleFiles.push('20261227234000_customer_address_book.sql');
laterConsoleFiles.push('20261228010000_item_profit_choices.sql');
laterConsoleFiles.push('20261228020000_review_plan_pins.sql');
laterConsoleFiles.push('20261230050000_captain_sale_directory.sql', '20261230060000_captain_quick_count.sql');
// The console's searches, the postponed appointment on the order, the result of a follow-up call and the known customer
// change functions of the whole chain above.
laterConsoleFiles.push('20261231030000_console_search.sql', '20261231031000_console_order_appointment.sql',
  '20261231032000_quick_search_answer.sql', '20261231033000_followup_result.sql', '20261231034000_known_customer.sql');
// The console's steps on several orders at once, their «تراجع», the choice of a captain, the table of prices and the sorts of
// its lists call or change functions of the chain above.
laterConsoleFiles.push('20261231035000_order_batches.sql', '20261231035200_order_undo.sql',
  '20261231035400_order_captains.sql', '20261231035600_product_prices.sql', '20261231035800_list_sorts.sql');
const journalEntry = file => ({ version: file.slice(0, 14), name: file.slice(15, -4) });
const journalIdentity = journal => journal.map(({ version, name }) => ({ version, name }));

// Owner monitoring is independent of the historical rollout and requires the newer service tables.
laterConsoleFiles.push('20261231051000_owner_system_health.sql', '20261231051100_owner_app_timing.sql');
// The cost and the company's profit of an order, for the accounts that may read them: over the functions of the orders above.
laterConsoleFiles.push('20261231075800_order_cost_access.sql');
// The console's «ما ينتظرك»: the low-stock rule, the waiting work, the notification centre and what changed in the activity
// log. The first two write again functions that 20261231030000 changed, and search with its helpers.
laterConsoleFiles.push('20261231080000_stock_low_rule.sql', '20261231081000_console_waiting_work.sql',
  '20261231082000_console_notifications.sql', '20261231083000_audit_log_changes.sql');
// A captain's cash beside a pickup reads the custody, the pickups and the transfers of the chain above.
laterConsoleFiles.push('20261231084000_pickup_captain_cash.sql');
// The days in the proposed transfer: it replaces a console function and reads the helpers of 20261231080000.
laterConsoleFiles.push('20261231085000_transfer_draft_days.sql');
// A captain's question answered with its action: it calls the steps on the orders above and changes three functions of the chain.
laterConsoleFiles.push('20261231090000_decision_resolve.sql');
// The closed rounds that wait come oldest first: one function of the captains' work, written again.
laterConsoleFiles.push('20261231090500_rounds_oldest_first.sql');
// The console's phone notices patch the withdrawal request and the browser registration of the chain above, and take the map
// from a notice to its section from the notification centre.
laterConsoleFiles.push('20261231091000_console_push.sql');
// A captain closes his own round: it writes the captains' statement again and patches the notices of the two files above.
laterConsoleFiles.push('20261231105000_captain_closes_his_round.sql');
// Whose lines of the activity log an account reads (29 December 2026).
laterConsoleFiles.push('20261231105500_audit_log_scope.sql');
// Present a sales draw ticket once and keep the same ticket for deferred deposit.
laterConsoleFiles.push('20261231105700_plus_ticket_tear.sql');
// Goal receipts precede the challenge review. Switching uses the reviewed join and leave functions.
laterConsoleFiles.push('20261231110000_company_goal_receipts.sql');
laterConsoleFiles.push('20261231110500_team_challenge_schedule_review.sql');
laterConsoleFiles.push('20261231111000_team_challenge_switch.sql');
// The captain's custody in pickups with the finance right (29 December 2026).
laterConsoleFiles.push('20261231111500_pickup_custody_right.sql');
// No reply to a captain's request over another one unseen (29 December 2026).
laterConsoleFiles.push('20261231112000_decision_answer_once.sql');
// The ring of a fast order patches Express (20261216190000) and asks for a captain's phones as the console's notices do.
laterConsoleFiles.push('20261231113000_express_ring.sql');

// Batch reads and selective foreign-key probes, after the December migrations.
laterConsoleFiles.push(
  '20270101080000_query_path_indexes.sql',
  '20270101081000_catalogue_read_cost.sql',
  '20270101082000_batch_order_marks_and_balances.sql',
  '20270101083000_admin_catalogue_stock_totals.sql',
);

// Read batches rely on the completed console access, Ads and catalogue chains.
laterConsoleFiles.push('20270102100000_batch_console_reads.sql', '20270102100100_batch_api_reads.sql',
  '20270102100200_availability_batches.sql', '20270102100300_showcase_chat_batches.sql',
  '20270102100400_pickup_receipts_batch.sql', '20270102100500_batch_card_events.sql',
  '20270102100600_catalogue_band_batch.sql', '20270102100700_redemption_receipts_batch.sql',
  '20270102100800_batch_input_validation.sql', '20270102100900_address_book_batch.sql');

function productionMigrationPlan(files) {
  assert.equal(new Set(files.map(file => file.slice(0, 14))).size, files.length, 'Duplicate source migration version');
  for (const file of adsFiles) assert.ok(files.includes(file), `Missing reviewed Ads migration: ${file}`);
  // A pinned number belongs to its migration only, and that migration keeps it (pinnedMigrationSources checks the text).
  for (const [pinned] of pinnedMigrations) {
    for (const file of files) {
      assert.ok((file.slice(0, 14) === pinned.slice(0, 14)) === (file.slice(15) === pinned.slice(15)),
        `Pinned production migration renumbered or its number reused: ${pinned} (${file})`);
    }
  }
  const rollout = rolloutFiles.filter(file => files.includes(file));
  assert.ok(!rollout.length || rollout.length === rolloutFiles.length, 'Incomplete gallery and Realtime rollout sources');
  // The section-access release depends on the owner-access release. These older
  // rehearsals build the baseline before that dependency was installed.
  // Keep the reviewed historical order. The later January index batch can land on
  // its branch independently; these four reads belong ahead of that batch.
  const referenceFiles = [
    '20261231122000_store_reference.sql',
    '20261231122100_sales_reference_revisions.sql',
    '20261231122200_console_reference_reads.sql',
    '20261231122300_captain_reference.sql',
  ];
  const releases = laterConsoleFiles.slice();
  const next = releases.findIndex(file => file > referenceFiles[0]);
  releases.splice(next < 0 ? releases.length : next, 0, ...referenceFiles);
  const throughAds = files.filter(file => !ownerAccessFiles.includes(file) && !consolePermissionFiles.includes(file) && !releases.includes(file)).sort();
  // Later Ads migrations build on the reviewed six, so a pre-Ads database can only receive them after the release.
  const laterAdsFiles = throughAds.filter(file => laterAdsMigrations.includes(file) || heldAdsMigrations.includes(file));
  const productionFiles = throughAds.filter(file => !adsFiles.includes(file) && !laterAdsFiles.includes(file));
  const heldFiles = throughAds.filter(file => heldAdsMigrations.includes(file));
  return {
    productionFiles,
    laterAdsFiles,
    previewOnlyFiles: [...adsFiles],
    sourceJournal: productionFiles.map(journalEntry),
    fullJournal: throughAds.map(journalEntry),
    releasedJournal: throughAds.filter(file => !laterAdsFiles.includes(file)).map(journalEntry),
    heldFiles,
    consolePermissionFiles: consolePermissionFiles.filter(file => files.includes(file)),
    rolloutFiles: rollout,
    performanceFiles: performanceFiles.filter(file => files.includes(file)),
    laterConsoleFiles: releases.filter(file => files.includes(file)),
    waitingJournal: throughAds.filter(file => !heldFiles.includes(file)).map(journalEntry),
  };
}

function assertProductionJournal(journal, expectedSources) {
  assert.deepEqual(journalIdentity(journal), expectedSources, 'Production migration versions or names differ from GitHub');
}

// Until the owner approves the official release, production runs without the held migrations.
function completeAdsJournal(journal, plan) {
  const versionSet = new Set(journal.map(row => row.version));
  const heldRecorded = (plan.heldFiles ?? []).some(file => versionSet.has(file.slice(0, 14)));
  return heldRecorded || !plan.waitingJournal ? plan.fullJournal : plan.waitingJournal;
}

function productionAdsState(journal, plan) {
  const versionSet = new Set(journal.map(row => row.version));
  const recordedAds = adsFiles.filter(file => versionSet.has(file.slice(0, 14))).length;
  if (recordedAds === 0) {
    assertProductionJournal(journal, plan.sourceJournal);
    return 'pre-ads';
  }
  assert.equal(recordedAds, adsFiles.length, 'Production Ads migration journal is incomplete');
  // Right after the reviewed release, the later Ads migrations may still be waiting for their own deployment.
  const laterRecorded = (plan.laterAdsFiles ?? []).some(file => versionSet.has(file.slice(0, 14)));
  assertProductionJournal(journal, laterRecorded || !plan.releasedJournal ? completeAdsJournal(journal, plan) : plan.releasedJournal);
  return 'applied';
}

function reviewedAdsSources(directory = migrationDirectory) {
  return reviewedMigrations.map(([file, expectedSha]) => {
    const source = fs.readFileSync(path.join(directory, file), 'utf8');
    const sha = createHash('sha256').update(source).digest('hex');
    assert.ok(sha === expectedSha, `Reviewed Ads migration changed: ${file}`);
    return { ...journalEntry(file), file, source, sha };
  });
}

function pinnedMigrationSources(directory = migrationDirectory) {
  return pinnedMigrations.map(([file, expectedSha]) => {
    const source = fs.readFileSync(path.join(directory, file), 'utf8');
    const sha = createHash('sha256').update(source).digest('hex');
    assert.ok(sha === expectedSha, `Pinned production migration changed: ${file}`);
    return { ...journalEntry(file), file, source, sha };
  });
}

function assertAdsMigrationText(records, sources, label = 'Ads') {
  const byVersion = new Map(records.map(row => [row.version, row]));
  for (const migration of sources) {
    const record = byVersion.get(migration.version);
    assert.ok(record?.name === migration.name && record.statements?.length === 1
      && record.statements[0] === migration.source, `Live ${label} migration text differs from reviewed source: ${migration.version}`);
  }
}

async function assertProductionAdsArtifacts(client, state) {
  const { rows: [overview] } = await client.query(`select
    (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='naturecare_private' and c.relkind in ('r','p') and left(c.relname,4)='ads_') tables,
    (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='naturecare_private' and c.relkind in ('r','p') and c.relname=any($1::text[])) required_tables,
    exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('public','naturecare_private') and left(p.proname,4)='ads_') functions_present,
    to_regprocedure('naturecare_private.statement_json_before_ads(uuid)') is not null statement_wrapped,
    exists(select 1 from pg_constraint where conrelid='naturecare_private.ledger_entries'::regclass
      and conname='ledger_entries_kind_check' and position('ad_campaign_' in pg_get_constraintdef(oid))>0) ledger_updated,
    exists(select 1 from storage.buckets where id='ads-creatives') bucket_present,
    exists(select 1 from pg_policy where polrelid='storage.objects'::regclass and left(polname,7)='nc_ads_') policies_present`, [adsTables]);
  if (state === 'pre-ads') {
    assert.ok(overview.tables === 0 && !overview.functions_present && !overview.statement_wrapped
      && !overview.ledger_updated && !overview.bucket_present && !overview.policies_present,
    'Production contains unrecorded Ads artifacts');
    return;
  }

  assert.ok(overview.required_tables === adsTables.length && overview.functions_present && overview.statement_wrapped
    && overview.ledger_updated && overview.bucket_present && overview.policies_present,
  'Approved Ads schema is incomplete');
  const { rows: [protection] } = await client.query(`select
    (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='naturecare_private' and c.relkind in ('r','p') and left(c.relname,4)='ads_'
      and (not c.relrowsecurity or has_table_privilege('anon',c.oid,'select,insert,update,delete')
        or has_table_privilege('authenticated',c.oid,'select,insert,update,delete'))) unprotected_tables,
    (select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('public','naturecare_private') and left(p.proname,4)='ads_'
      and has_function_privilege('anon',p.oid,'execute')) anonymous_rpcs,
    (select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and (left(p.proname,9)='ads_meta_' or p.proname in
        ('ads_primary_account','ads_store_account_verification','ads_store_launch_verification'))
        and (has_function_privilege('authenticated',p.oid,'execute')
          or not has_function_privilege('service_role',p.oid,'execute'))) incorrect_service_rpcs,
    (select count(*)::int from pg_policy where polrelid='storage.objects'::regclass
      and left(polname,7)='nc_ads_' and not polpermissive) restrictive_storage,
    (select not public from storage.buckets where id='ads-creatives') private_bucket,
    to_regprocedure('public.ads_member_workspace()') is not null member_workspace,
    to_regprocedure('public.ads_admin_workspace()') is not null admin_workspace,
    to_regprocedure('public.ads_admin_accounts()') is not null admin_accounts`);
  assert.ok(protection.unprotected_tables === 0 && protection.anonymous_rpcs === 0
    && protection.incorrect_service_rpcs === 0 && protection.restrictive_storage === 5
    && protection.private_bucket && protection.member_workspace && protection.admin_workspace && protection.admin_accounts,
  'Production Ads authorization or storage policy verification failed');
}

module.exports = {
  migrationDirectory, sourceMigrationFiles, ownerAccessFiles, journalEntry, productionMigrationPlan, assertProductionJournal, productionAdsState,
  completeAdsJournal,
  reviewedAdsSources, pinnedMigrationSources, assertAdsMigrationText, assertProductionAdsArtifacts,
};
