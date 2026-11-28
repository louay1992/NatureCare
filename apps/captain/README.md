# NatureCare Captain — React Native / Expo

[NatureCare Captain 2.1.2](https://github.com/louay1992/NatureCare/releases/tag/captain-v2.1.2) uses TypeScript, React Native and Expo. The signed Android release uses package `net.naturecare.delivery.captain`, version code `20102`, and supports Android 7 and later. The app uses the authenticated RPCs and RLS of the same Supabase project as [the web console](../../README.md).

The release assets include `SOURCE_COMMIT.txt` and `SHA256SUMS`. The compact order card shows the delivery address, order note, collectible amount and item count. Phone, WhatsApp and maps stay visible when the card is collapsed. The status button sits beside the delivery action.

## Run and verify

From `apps/captain`, use Node 24 and `npm ci`, then:

- `npm run typecheck`
- `npm test`
- `npm run export:web`
- `npm run test:browser` (install root dependencies and Playwright Chromium first)
- `npm run export:android`
- `CAPTAIN_PREVIEW=1 npm run prebuild:android`, then `./android/gradlew -p android assembleRelease`

The CI workflow builds a standalone Android preview with package `net.naturecare.delivery.captain.preview`. It installs alongside the existing app. Device FCM is disabled for this preview because the existing sender restricts delivery to the original captain package. A separate production-candidate job builds the original package **unsigned**, runs native binding tests, checks package/version/receiver, and publishes a clearly labelled unsigned artifact for signing.

The public Firebase client configuration in `firebase-client.public.json` was recovered from the original signed NatureCare Captain 1.0 APK (SHA-256 `063d8ba9eca8ea2515c0b166dae27710113f6ad718157370223416644fff7dcc`), and contains no service-account credentials or private keys. Its project and Android package are validated before builds. `GOOGLE_SERVICES_FILE` can override it. Set `CAPTAIN_REQUIRE_FIREBASE=1` and prebuild without `CAPTAIN_PREVIEW` for a production candidate. Production release builds are deliberately **unsigned** by the config plugin; sign the resulting APK with the permanent Captain 2.0 release key (certificate SHA-256 `a4e18905a53de6c77fa238cfbbc238589655928694e51614102b81ad67ad6b62`). The unavailable 1.0 key used `3dd73540c40e8134c7071630fd931c6e1f7d25e3ea07fffa3e5e411ee30403a1`; the user authorized a new permanent key during testing. It was backed up separately. Never regenerate it for an update from 2.0.0. This Expo/RN baseline requires Android 7 or newer; the old host supported Android 6.

## Upgrade and background delivery

- Native data-only FCM handling validates the server binding and scope before showing a notification on the existing `delivery_updates` channel. Presentation does not require a JS runtime, session refresh, or decrypted offline snapshot. Queued notifications after logout are rejected. Token rotation and offline unbinding use WorkManager retries.
- The original `native-push-v1` installation identity and binding are retained. Native binding generation rejects a late bind after logout/account change.
- On first startup, a local WebView document at the existing deployment origin imports the old `sb-captain-auth` session into the encrypted native vault. It never loads a remote script or deletes the old WebView storage. The import respects the old signed-out marker and validates the token issuer and user identity. Existing server records and accounting RPCs are unchanged.
- The release checker reads the [Android release branch](https://github.com/louay1992/NatureCare/blob/android-releases/latest.json) and the [same-origin download feed](https://naturecare-operations.netlify.app/downloads/latest.json). Both publish the Captain `2.1.2` package and its SHA-256. `applications.nature-care.net` serves the separate `app.hhyyw.captain` package. Publish the signed APK before advancing the feed, and retain its immutable URL, hash, size and exact build source commit.
- A matching package, higher version and matching certificate are necessary for Android upgrade acceptance. Updates must match the permanent 2.0.0 certificate and retain all storage keys. Actual replacement, data continuity and device behavior still require an Android device check; the unsigned candidate is not an installable release. Android 6 devices must retain the previous compatible APK.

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
| Animation | NatureCare green/ivory palette and existing SVG icons, the exact captain motorbike logo with the same horizontal motion, fading/blur transitions, pressed buttons, sliding navigation indicator, bell shake |
| Offline | Encrypted account-scoped read-only snapshot, token/subscription/4-hour expiration, rollback checks, logout purge |
| Updates | Existing APK manifest/domain/size/SHA-256 validation, native archive package/version/certificate verification, and Android installer; optional Expo OTA only when explicitly configured |

The approved picking basket aggregates all `in_delivery` orders, tracks item quantities, invalidates increased/unseen quantities, supports kinds/units badge preference and shows readiness at zero. Captain preferences are encrypted per account on this device and survive logout; customer/order data is purged. They include card detail, sort, motion, font, home, haptics, balance visibility and basket side.

The login form uses keyboard avoidance on Android and iOS, collapses the decorative header while typing, scrolls the inputs into view and advances from mobile number to password. The submit action dismisses the keyboard. Native IME/device behavior remains part of the device checks below.

## Device verification

Web integration fixtures cannot establish Android hardware behavior. Before replacing the old APK, verify the signed upgrade on a real device, foreground/background/terminated FCM, Android notification permission, phone/WhatsApp/maps, unknown-sources installation, offline expiry and animation comparison with the live app.

Inventory and fixed product prices remain governed by the backend RPCs. The client follows the commerce foundation: marketer orders cannot be reopened by a captain, their prices remain fixed, and delivery requires an allocated fulfillment warehouse. Existing operations orders retain their prior controls. Installing this UI release does not deploy backend migrations.

Verified locally for 2.0.1: ESLint, TypeScript, 13 domain tests, isolated browser integration at 320/360/390/430 px and 844×390 landscape, long names/addresses, large amounts, large app text, popup bounds and contextual preference navigation. Expo Doctor passed 20/20 for the unchanged dependency baseline. Current Android build/native test results are recorded in CI. Hardware and signed-upgrade checks remain as listed above.

In 2.1.0, the dashboard suggests a next action from active orders and picking progress. Captain preferences retain the appearance, basket layout, and delivery hold duration per account. Status changes display after the server accepts the write. An independent refresh reconciles inventory and accounting and discards reads started before that write.

Since 2.1.1, the app checks the APK feed at startup independently of session loading and periodically while active. Optional Wi-Fi staging verifies the downloaded APK before offering the Android installer. Android presents its normal installation confirmation. Pull to refresh is available on the dashboard, orders, and account. Session renewal shows a checking state and preserves access controls and expiration.
