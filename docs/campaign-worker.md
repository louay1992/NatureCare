# Facebook campaign worker

Review only. The isolated suite runs with Node 24 and npm ci.

    node --test tests/campaign-worker.test.cjs tests/ads-instant-funding.test.cjs
    npm run build
    node tests/console-ad-accounts-browser.cjs

## Release gates

- Keep CAMPAIGN_LAUNCH_ENABLED absent or false through deployment and review. No member submission alone authorizes launch. Never backfill approvals. Review source of funds, account, verified Page, exact target, creative, regional eligibility and minimum budget first.
- Apply migration 20261216220000 before the clients. Deploy campaign-worker using its config.toml entry. Keep the company read credential in place. Configure the separate CAMPAIGN_META_TOKEN for the same company system user with ads_management and the existing account and Page read grants. Set META_ADS_COMPANY_AD_ACCOUNT_ID and the existing company secrets. Never put the write scope in member login, a mobile build, a log or the browser bundle. Verify token expiry and renew before expiration.
- Store a random secret of at least 32 bytes as CAMPAIGN_WORKER_KEY and in Vault as campaign_worker_key. Set campaign_project_ref in Vault to the deployment project ref. Install scripts/schedule-campaign-worker.sql once under an administrator with cron and pg_net. The task wakes every minute only for due rows. Inspect cron and function errors before independently authorizing paid launch.
- Check business validation, verified phone and billing within Ads Manager. Only enable the launch flag after separate release and spending authorization. Approval requires an operator who is also owner and finance admin. Each campaign has a separate confirmation and a 10 minute approval window.
- The worker uses the accepted total as a lifetime cap even for a daily input, so actual delivery can vary by day. The Facebook path requires unambiguous Syrian geography, the correct company account, a verified Page and supported creative. For missing forms, pixels, unstructured audience, custom message flows, video, other destinations or partner accounts keep the manual path. Never widen location or silently discard audience instructions.
- Disabling launch blocks new builds. For active runs request stop and confirm on Meta. Keep the monitor and credentials available until reconciliation. Uncertain creation enters review without replay. Search the pinned account for the exact NC campaign UUID and reconcile any paused objects before manual recovery.
- Insufficient data never authorizes a refund. Stop confirmation plus 72 hours and repeated matching spend for at least 24 hours are required. Reports use campaign-level cumulative spend, inline link clicks and messaging conversations. Currency, account and ID mismatches, decreasing totals and overruns require investigation. Retain the original receipt and wallet lock. No automatic second debit.
