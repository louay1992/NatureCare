# NatureCare Captain — React Native / Expo

Rebuild of the live captain application at `applications.nature-care.net/captain`, using TypeScript, React Native and Expo. The reference source is main commit `7df50bb64dc6511694ed562b79395ede7af0a23e`; its captain JS, CSS, mobile UI and notification center were compared byte-for-byte with the deployed files on 28 November 2026.

The existing admin/web applications and backend remain the source of truth. The native app uses the existing authenticated Supabase RPCs and RLS. No database migration or production deployment is included.

## Run and verify

From `apps/captain`, use Node 24 and `npm ci`, then:

- `npm run typecheck`
- `npm test`
- `npm run export:web`
- `npm run test:browser` (install root dependencies and Playwright Chromium first)
- `npm run export:android`
- `CAPTAIN_PREVIEW=1 npm run prebuild:android`, then `./android/gradlew -p android assembleRelease`

The CI workflow builds a standalone Android preview with package `net.naturecare.delivery.captain.preview`. It installs alongside the existing app. Device FCM is disabled for this preview because the existing sender restricts delivery to the original captain package.

For the original package, supply the existing Firebase Android configuration through `GOOGLE_SERVICES_FILE`, then prebuild without `CAPTAIN_PREVIEW`. Production release builds are deliberately **unsigned** by the config plugin; sign the resulting APK with the original captain signing key. Do not use a new certificate for an upgrade. This Expo/RN baseline requires Android 7 or newer; the old host supported Android 6.

## Behavior retained

| Area | Native implementation |
| --- | --- |
| Login | Existing email/phone login, Arabic/Persian digits, Syrian phone normalization |
| Orders | Existing status chips, global search, compact expandable cards, notes, totals, products, status history |
| Status changes | Same `set_order_status`, `deliver_order`, `cancel_order`, `restore_order` RPCs and confirmations |
| Prices | Request approval; direct item changes only when enabled in existing admin settings; server permissions remain authoritative |
| Contact | Phone, WhatsApp, safe map links and sharing |
| Account | Server balance, payments, delivery fees and full `captain_statement` ledger, independent of recent order limit |
| Warehouse | Stock list, search, low/out filters |
| Notifications | Bell-origin popup, categories, unread indicator, read all, order links; native device binding and stale-account filtering |
| Animation | Original palette and SVG icons/truck, fading/blur transitions, pressed buttons, sliding navigation indicator, bell shake |
| Offline | Encrypted account-scoped read-only snapshot, token/subscription/4-hour expiration, rollback checks, logout purge |
| Updates | Existing APK manifest/domain/size/SHA-256 validation, native archive package/version/certificate verification, and Android installer; optional Expo OTA only when explicitly configured |

The approved picking basket aggregates all `in_delivery` orders, tracks item quantities, invalidates increased/unseen quantities, supports kinds/units badge preference and shows readiness at zero. Captain preferences are encrypted per account on this device and survive logout; customer/order data is purged. They include card detail, sort, motion, font, home, haptics, balance visibility and basket side.

## Release verification still required

Web integration fixtures cannot establish Android hardware behavior. Before replacing the old APK, verify the signed upgrade on a real device, foreground/background/terminated FCM, Android notification permission, phone/WhatsApp/maps, unknown-sources installation, offline expiry and animation comparison with the live app.

The new business specification's reservation-on-`in_delivery` rule is a **backend change**, distinct from this native rewrite. The current backend still controls inventory through its existing RPCs. Do not claim the new reservation rule is deployed by installing this client. Likewise, product pricing snapshots remain governed by the existing server; this app sends no catalog repricing on status changes.

Verified locally: ESLint, TypeScript, 10 domain tests, isolated browser integration at 360/390/430 px and Expo Doctor (20/20). Hardware and signed-upgrade checks remain as listed above.
