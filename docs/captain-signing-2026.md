# NatureCare Captain signing identity

Permanent experimental-release identity created with the owner's explicit authorization on 28 November 2026.

- Package: `net.naturecare.delivery.captain`
- Alias: `naturecare-captain-release-2026`
- Certificate SHA-256: `a4e18905a53de6c77fa238cfbbc238589655928694e51614102b81ad67ad6b62`
- Original unavailable identity: `3dd73540c40e8134c7071630fd931c6e1f7d25e3ea07fffa3e5e411ee30403a1`

Use this same new identity for every following captain release. Do not create another key because a temporary workspace is gone. Private key material and passwords must never enter this public repository or release assets.

The owner's private files contain `NatureCare-Captain-Signing-Recovery-2026-11-28.zip` under `NatureCare/Android-Signing`. This complete recovery kit includes the PKCS12 keystore, its alias and passwords, the public certificate and an age recovery identity. It needs no missing external password file. Independent files `NatureCare-Captain-Signing-Backup-2026-11-28.tar.age` and `NatureCare-Captain-Recovery.agekey` are also saved. Encryption/decryption and recovered-keystore SHA-256 were verified before use. Locate these exact names before any future signing work.

The old signed 1.0 APK cannot be replaced in place by a different signing certificate. The owner accepted a new key during experimentation. A fresh install is required for old-key installations; server accounts, orders and balances are not changed. Future APKs signed with this identity retain package identity and must increase versionCode.

The existing administrator application retains its previous signing identity.

## Verified 2.0.0 build

- CI run: `46149897818` (all captain jobs passed).
- Exact binary build source: `e2ad915a7f38005f23e22d5bbc692e25325f19bb`.
- Native branch head with identical tree: `caa946727bd0ee6b40f117b2d5a5b674c97006d7`.
- Signed APK SHA-256: `a643dfc37935568a2e8294575ba3494a340311b1952107c16bb5b7ef3fc3a851`.
- Package/version: `net.naturecare.delivery.captain`, 2.0.0, versionCode 20000, Android 7+.
- Automated validation covers domain/browser/native binding tests, native receiver inclusion, original Firebase project/app ID, exact motorbike pixels, APK signature and original-key mismatch. Actual signed upgrade from the unavailable old key is impossible; device FCM/installer checks remain device checks.

## Verified 3.0.0 build

- CI run: `46325228611` (all captain jobs passed on PR #47 head `37e40e48749f9f6d349b18994f22add59b2e23de`).
- Exact binary build source: `21d77e4641c6b0c67d4e38de30dae8d50488473b` (that head merged into main `35932c9`).
- Unsigned candidate SHA-256: `0af474a0498522929e50d084708e050d5151f036345871bdc3efd57be585c424`.
- Signed APK `Delivery-Captain-3.0.0.apk` SHA-256: `3251883f6fdd8856a82b3a41ea9cb52521987a05452b2bf69c099004855938c7`.
- Signed locally with `apksigner` (v2 + v3, as 2.1.5) by the same identity `a4e18905…6b62`. The keystore was decrypted from the age backup into a private tmpfs directory, its SHA-256 `412d0338…` checked, and the plaintext shredded right after signing.
- Package/version: `net.naturecare.delivery.captain`, 3.0.0, versionCode 30000, Android 7+, arm64-v8a and armeabi-v7a.
- Upgrade from 2.1.5 (`84096ae7…f2b7`), checked statically: same package, certificate, minSdk and ABIs; higher versionCode; identical 33 permissions and 27 components; the only new entries are the two bundled Arabic fonts. Installing over 2.1.5 on a real phone remains a device check.
- Published 30 November 2026 as [captain-v3.0.0](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.0.0) (tag on main `794483fa6769b734d4820c3cf42c5f0cbdb36e26`, whose `apps/captain` tree equals the build source). The owner uploaded the asset; the session re-downloaded it from GitHub and from both site paths and got the same SHA-256. `android-releases/latest.json` announces it from `d75a0fa`.

## Verified 3.2.0 build

- Published 30 November 2026 as [captain-v3.2.0](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.2.0), targeting main `c7c7821531895f9ce1fba724a832de6172b3a885`.
- Build run `46361616203`; exact build checkout `c52633006f58f5591d7a61783d18fd1cae060ec3` (GitHub's test merge of `085948f` into `794483f`). Its Captain tree `0cfc986448db41f3883b589bbf1e6b31eabd0ad5` equals the reviewed and merged Captain source.
- Unsigned candidate SHA-256: `9d9c040e05b8a41c46635086570c1d27a444f4ad095ebf41b2197564c5c80089`.
- Signed `Delivery-Captain-3.2.0.apk`: 52,195,496 bytes; SHA-256 `daacfe6d8036e75ec88da964feadf284302cde47360767ba4507ef0f412022c1`. Verified v2 and v3 signatures with the same approved certificate `a4e18905a53de6c77fa238cfbbc238589655928694e51614102b81ad67ad6b62`.
- The recovery kit was verified against the saved keystore and certificate hashes. Signing used a private tmpfs directory removed immediately afterward; no private signing material entered GitHub or the public assets.
- Static upgrade comparison against the published 3.0.0 confirms the same package, certificate, minSdk 24, ARM ABIs and 33 permissions, with versionCode increased from 30000 to 32000. This is not a signed upgrade test on an ARM phone.
- Native transfer acceptance `46369794327` passed on Android 15. The Captain unit and modern/legacy pickup browser journeys passed; physical biometrics, TalkBack, foreground/background FCM and signed in-app installation remain device acceptance checks.
- Re-downloaded the published GitHub asset and compared every byte with the signed local APK. Feed commit `42a8711271a6223742f45343f999f07ed21ad3f5` announces 32000. Both `/downloads/delivery-captain.apk` and the version-and-hash-pinned site URL return the same size and SHA-256. The production release checker returns the update for installed 30000 and no update for installed 32000.
- A second signing of the same source (Claude, from CI run `46360257247` on `fb3ca16`, Captain tree `0cfc986`) was delivered to the owner before publication and is **not** the published asset: unsigned SHA-256 `c175cbe9…63d3`, signed SHA-256 `53a1b826ad482adb3d63dd93bbae78381bbb372e6e99ec70fedccb6ded382e4a`, same certificate. Both install over 3.0.0; the feed announces the published `daacfe6d…22c1`.

## Verified 3.3.0 build (signed, not yet published)

- Source: main `58c43f19393a38c019d07783b62a0e73e85b46b0` (merge of #55). Build run `46424403415`; exact build checkout `3950afc1dfac3e79b11da779bb0f6fcf5734db0f`, whose whole tree `0bf6acf` equals the merge commit's.
- Unsigned candidate SHA-256: `7e3b517b2df984b04c21fb51cbd1be4bd8d973bf7f679af3a737bdcd70c33c57`.
- Signed `Delivery-Captain-3.3.0.apk` (Claude): 52,215,976 bytes; SHA-256 `5e24c8d12879a980260871c006f1a9b27b162f5bf8c420403c0d4cf936e2114e`. v2 and v3 signatures, one signer, the approved certificate `a4e18905…6b62`. The keystore was decrypted into a private tmpfs directory, its SHA-256 `412d0338…` checked, and the plaintext shredded right after signing.
- Package/version: `net.naturecare.delivery.captain`, 3.3.0, versionCode 33000, minSdk 24, targetSdk 36, arm64-v8a and armeabi-v7a.
- Static upgrade comparison against the published 3.2.0 (`daacfe6d…22c1`, re-downloaded from the release): same package and certificate, versionCode 32000 → 33000, same minSdk and ABIs, identical 33 permissions and 31 manifest components. Not a signed upgrade on an ARM phone.
- Native transfer acceptance `46424403493` passed on the #55 head `b915497` (same Captain tree `b7b10a9`), including the home-bar snapshot with the raised «+» whole.
- Delivered to the owner with the source ZIP of the merge commit, `SHA256SUMS` and a verification report. Publishing needs the owner to create `captain-v3.3.0`; then `android-releases/latest.json` is updated.

## Verified 3.4.0 build (published)

- Source: main `8e217d0788c092a46a166bcabb7b3fb064847dd4` (merge of #65, head `72b2922`). Build run `46481892492`, job `production-candidate`; exact build checkout `ac3e6c1d31775a30166c1151655a7ffb2de344e3` (GitHub's test merge of `72b2922` into `3e81383`), whose whole tree `7d68ae6` equals the merge commit's.
- Unsigned candidate SHA-256: `273da9497881ccf0429342a72490efa6356b7cc9775de737b285894a71a8ea70` (matches the build's own `SHA256SUMS`).
- Signed `Delivery-Captain-3.4.0.apk` (Claude): 52,412,584 bytes; SHA-256 `8a03e3e038bd623a40b6471c9abdd1b6172732b1700fda2bef91d220eeac8484`. v2 and v3 signatures, one signer, the approved certificate `a4e18905…6b62`; zipalign verified. The keystore was decrypted into a private tmpfs directory, its SHA-256 `412d0338…` checked, and the plaintext shredded right after signing.
- Package/version: `net.naturecare.delivery.captain`, 3.4.0, versionCode 34000, minSdk 24, targetSdk 36, arm64-v8a and armeabi-v7a.
- Static upgrade comparison against 3.3.0 (`5e24c8d1…114e`): same package and certificate, versionCode 33000 → 34000, same minSdk and ABIs, identical 33 permissions and 31 manifest components. Not a signed upgrade on an ARM phone.
- Native transfer acceptance `46481892339` and marketer acceptance `46481891599` passed on the #65 head.
- Delivered to the owner with the source ZIP of the merge commit (SHA-256 `15615891e755408b85984ec89428ff46d18be02b439c341dd5b153c71a3f3a0b`), `SHA256SUMS` and a verification report. 
- Published 30 November 2026 as [captain-v3.4.0](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.4.0), targeting main `e53d464a8e982452ce45777a7d611588a671193c`. ChatGPT created the release at the owner's request, because Claude's cloud session cannot create releases. Asset `814081853`.
- Claude re-downloaded the asset from GitHub; it is byte-identical to the signed APK (`8a03e3e0…8484`).
- Feed commit `060bd65` on `android-releases` announces 34000. The raw GitHub feed and `/downloads/latest.json` both serve it. `/downloads/delivery-captain.apk` and the version-and-hash-pinned site URL return the same size and SHA-256.
- The app's own `checkReleaseFeeds`, run against the production feeds, offers 3.4.0 to installed 32000 and 33000, and nothing to 34000.
- 3.3.0 was never published. 3.4.0 replaces it and installs directly over 3.2.0.

## Verified 3.5.4 build (published)

- Source: main `c653088c881fff7fb5e57de3c1b36a8b2d0db1a4` (merge of #86, head `446fa1f`). Build run `46605878329`, job `production-candidate`; exact build checkout `edd4ad774a899c654a2561d52323449fbfcd1d82`, whose whole tree `0332a54` equals the merge commit's.
- Unsigned candidate SHA-256: `400318d38db4bf4e7ad6bf7fc546bbceab79b437b61ca1f5aa475fbe096f4133` (matches the build's own `SHA256SUMS`).
- Signed `Delivery-Captain-3.5.4.apk` (Claude): 54,354,978 bytes; SHA-256 `05c125f6cdaf3989f4e95a00abbcd56654c97d793b8b379caddad910c5e427bf`. v2 and v3 signatures, one signer, the approved certificate `a4e18905…6b62`; zipalign verified. Keystore decrypted into a private tmpfs directory, SHA-256 `412d0338…` checked, plaintext shredded right after signing.
- Package/version: `net.naturecare.delivery.captain`, 3.5.4, versionCode 35004, minSdk 24, arm64-v8a and armeabi-v7a. The embedded app config has `updates: {enabled: false}`.
- Static upgrade comparison against the published 3.5.3 (`91c0fad6…9344`): same package and certificate, versionCode 35003 → 35004, identical 33 permissions and 32 manifest components. Not a signed upgrade on an ARM phone.
- Captain transfer acceptance on Android 15 passed on the #86 head, including the Club rewards screen and the native crash report (build 35004).
- Delivered to the owner with the source ZIP of the merge commit (SHA-256 `4846e8d2a9caa0b3f6cf963603459e8ff9da50ff23fff87420da3f1118c131e2`), `SHA256SUMS` and a verification report. Published as below.
- Published 1 December 2026 as [captain-v3.5.4](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.5.4) (release `464511180`), targeting main `c653088`. ChatGPT created the release at the owner's request; asset `816610264`. Claude re-downloaded it: byte-identical to the signed APK (`05c125f6…27bf`).
- Feed commit `e07436c` on `android-releases` announces 35004. The raw GitHub feed and `/downloads/latest.json` both serve it, and `/downloads/delivery-captain.apk` and the version-and-hash-pinned site URL return the same size and SHA-256.
- The app's own `checkReleaseFeeds`, run against the production feeds, offers 3.5.4 to installed 32000, 33000, 34000 and 35003, and nothing to 35004.

## Verified 3.5.5 build (published)

- Source: main `166987ce9196933dbb112af3005dde533735533a` (merge of #95, which completes #91: personal orders paid from balances). Build run `46696468637`, job `production-candidate`; build checkout `a39f089b8d9d4d9bd7f61c3e941a55793050b096`, whose whole tree `33249a4` equals the merge commit's.
- Unsigned candidate SHA-256: `c39a4e15260537fe85f8b7fbe433e5b59d637777100e1512709cfc50942ea3e7` (matches the build's own `SHA256SUMS`).
- Signed `Delivery-Captain-3.5.5.apk` (Claude): 54,359,074 bytes; SHA-256 `d76f496cb31716126a822540d89cbd9d2b025e1ae36f25060813167b0809580e`. v2 and v3 signatures, one signer, the approved certificate `a4e18905…6b62`; zipalign verified; keystore decrypted into a private tmpfs, SHA-256 `412d0338…` checked, plaintext shredded right after signing.
- Package/version: `net.naturecare.delivery.captain`, 3.5.5, versionCode 35005, minSdk 24, arm64-v8a and armeabi-v7a; embedded config `updates: {enabled: false}`.
- Static upgrade comparison against 3.5.4 (`05c125f6…27bf`): same package and certificate, versionCode 35004 → 35005, identical 33 permissions and 32 manifest components.
- Required before `personal_orders_enabled` is turned on: captains must run 3.5.5 (3.5.4 shows the full total to collect on wallet-paid orders).
- Delivered to the owner with the source ZIP of the merge commit (SHA-256 `5e1cd146b2ee0299ef4f9746e3704370d9cbc9aa71b38cf67446185b440f14d5`), `SHA256SUMS` and a verification report. Published as below.
- Published 1 December 2026 as [captain-v3.5.5](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.5.5) (release `465155460`), tag on main `166987c`. ChatGPT created the release at the owner's request; asset `818540890`. Claude re-downloaded it: byte-identical to the signed APK (`d76f496c…580e`).
- Feed commit `1bb881c` on `android-releases` announces 35005. The raw GitHub feed and `/downloads/latest.json` both serve it, and `/downloads/delivery-captain.apk` and the version-and-hash-pinned site URL return the same size and SHA-256.
- The app's own `checkReleaseFeeds`, run against the production feeds, offers 3.5.5 to installed 34000 and 35004, and nothing to 35005.
- `personal_orders_enabled` stays `false` until captains have updated, a marketer build with the entry gating fix ships, and the owner decides.

## Verified 3.6.0 build (published)

- Source: main `ef275d1f28ce9c7957bea9fdb105374b22f8dab6` (merge of #100: captain peer operations with review fixes). Build run `46728160391`, job `production-candidate`; build checkout `243daa81a2c289e6e8c70f3d70573f07be8eff04`, whose whole tree `2cb8c87` equals the merge commit's.
- Unsigned candidate SHA-256: `fdcf859291b987637cd3db6fe619d6dda76c77cb588b1c5172949942b477bfbe` (matches the build's own `SHA256SUMS`).
- Signed `Delivery-Captain-3.6.0.apk` (Claude): 54,522,914 bytes; SHA-256 `59342d557662175d01ef3ddf6a6823463005f052efb90c01a9dbb79fc3f82863`. v2 and v3 signatures, one signer, the approved certificate `a4e18905…6b62`; zipalign verified; keystore decrypted into a private tmpfs, SHA-256 `412d0338…` checked, plaintext shredded right after signing.
- Package/version: `net.naturecare.delivery.captain`, 3.6.0, versionCode 36000, minSdk 24, arm64-v8a and armeabi-v7a; embedded config `updates: {enabled: false}` and the production backend.
- Static upgrade comparison against 3.5.5 (`d76f496c…580e`): same package and certificate, versionCode 35005 → 36000, identical 33 permissions and 35 manifest components.
- Production database: migrations `20261201174459`…`20261201174505` and `20261201180000` applied in one transaction after a dry run (custody ledger equals `captain_balances`; `stock_enabled` and `cash_enabled` false). Peer features stay hidden in the app until enabled.
- Delivered to the owner with the source ZIP of the merge commit (SHA-256 `8e6651d289163459bb4751c7f0791374780d217d36f6796025a57bcf37007f3e`), `SHA256SUMS`, a verification report and release steps.
- Published 1 December 2026 as [captain-v3.6.0](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.6.0) (release `465384171`), tag on main `ef275d1`, created by the owner from a prefilled link; asset `819082143`. Claude re-downloaded it: byte-identical to the signed APK (`59342d55…2863`).
- Feed commit `a0774d9` on `android-releases` announces 36000. The raw GitHub feed and `/downloads/latest.json` both serve it, and `/downloads/delivery-captain.apk` and the version-and-hash-pinned site URL return the same size and SHA-256.
- The app's own `checkReleaseFeeds`, run against the production feeds, offers 3.6.0 to installed 35004 and 35005, and nothing to 36000.
- Peer features (`stock_enabled`, `cash_enabled`) stay off until the owner enables them.

## Verified 3.6.1 build (published)

- [Captain 3.6.1](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.6.1) is tagged on production main `b6ddbfa79b65811714c8b52258d5a0f3e95b5daf`. [Build 47358124866](https://github.com/louay1992/NatureCare/actions/runs/47358124866) checked out `b2157c878b7497dd059955681308474b47fdb62e` with the same full source tree, `06898350322521b3d1d9fca0f18b5c78f76454a8`.
- The APK uses package `net.naturecare.delivery.captain`, version code 36001, minSdk 24 and ARM 32/64. APK Signature Schemes v2 and v3 verify against the approved certificate `a4e18905a53de6c77fa238cfbbc238589655928694e51614102b81ad67ad6b62`. All signed ZIP payload entries match the tested build.
- Public asset `832731162` contains 66,391,328 bytes. The re-downloaded file matches SHA-256 `91004a3be40b4cede3b2e33167a564382324733fb4da46d3025c03365d05a6ac`. The Android release feed `3c3240b99d921084900c2d50cc9f8cb3cc85bcef` announces 36001.
- [Android 15 transfer acceptance](https://github.com/louay1992/NatureCare/actions/runs/47358125179) passed. The static comparison with 3.6.0 confirms package and certificate continuity, a higher version code and the runtime camera permission for barcode scanning. The signed upgrade on a physical ARM device remains unverified.

## Verified 3.7.0 build (published)

- [Captain 3.7.0](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.7.0) (release `470794716`) is tagged on main `c2d4656a3ca9c4e9173b0b6040458cee410ba56d`, created by the owner from a prefilled link on 6 December 2026. It adds «الشحن والتسوية» (carrier settlements, PDF/Excel statements, lost or disputed parcels) and the two balances in «حسابي».
- [Build 47583316429](https://github.com/louay1992/NatureCare/actions/runs/47583316429) (workflow_dispatch on main `c2d4656a`), job `production-candidate`, artifact `15960605382`: unsigned candidate 66,476,864 bytes, SHA-256 `66f012cdb5ca23c8be0fd3a832c6187db9129ea57cae6ea5abe57599d098d13e`. The Captain tree is unchanged on main after it.
- Signed `Delivery-Captain-3.7.0.apk` (Claude): 66,489,632 bytes; SHA-256 `1ddd03e95cdc78641bedcc412d995c758dab790c11ff31647518539941b8834e`. apksigner (build-tools 36, archive SHA-1 checked against Google's index) v2 and v3, one signer, the approved certificate `a4e18905…6b62`; zipalign (4, 16 KB pages) verified. All 1413 ZIP entries are byte-identical to the tested candidate.
- The owner uploaded the recovery kit into the session. The PKCS12 keystore was extracted into a private tmpfs, its SHA-256 `412d0338…` checked, and every extracted file shredded right after signing. The uploaded ZIP itself is read-only to the session and could not be deleted; it lives only in the session's memory and goes with it. No private signing material entered GitHub or the release assets.
- Static comparison with the published 3.6.1 (`91004a3b…a6ac`): same package, certificate, permissions, minSdk 24 / targetSdk 36 and ARM 32/64 libraries; versionCode 37000 > 36001.
- Assets re-downloaded from GitHub are byte-identical: APK, `NatureCare-Captain-3.7.0-source.zip` (`git archive` of `c2d4656a`, SHA-256 `cc8f3c3de7920b062ac8bc60aecc08e18904faaf140fce454eb0d871ae4a94b2`), and the checksum and source-commit files. The browser renamed the last two to `SHA256SUMS.2` and `SOURCE_COMMIT.1.txt`; their contents are correct, and the session cannot edit releases to rename them.
- Feed commit `523b499d1b3339d5c15d3b2bb6657ffb41a8a924` on `android-releases` announces 37000. The raw GitHub feed and `/downloads/latest.json` both serve it; `/downloads/delivery-captain.apk` and the version-and-hash-pinned site URL return the same SHA-256. The app's own `checkReleaseFeeds` against the live feeds offers 37000 to installed 36000 and 36001, and nothing to 37000.
- Not tried: the signed upgrade on a physical Android device.

## Verified 3.8.0 build (published)

- [Captain 3.8.0](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.8.0) (release `473465454`, APK asset `849648288`) is tagged on main `37a4ef63d5500c92018664a146f2392957729577` (#264), created by the owner from a prefilled link on 8 December 2026. It carries everything merged since 3.7.0 (offers, barcode scanner, boxes and envelopes, payments, the login focus glow and shake).
- [Build 48009836883](https://github.com/louay1992/NatureCare/actions/runs/48009836883) (workflow_dispatch on main `37a4ef63`), artifact `16146397482`: unsigned candidate 66,782,752 bytes, SHA-256 `25f5aead7998d9ac829f70d5a293eb6c906b47c218cfc4e0a3331c1442324ca4`, `SOURCE_COMMIT.txt` = `37a4ef63`.
- Signed `Delivery-Captain-3.8.0.apk` (Claude): 66,796,832 bytes; SHA-256 `ace51cc3e1dafcbfedae01a91868c35d5c62bdb4e3f2f7c7788dc5d36942b2cb`. apksigner 0.9 (build-tools 36.0.0, archive SHA-1 `b0b63769…c6fb` checked against Google's index) v2 and v3, one signer, the approved certificate `a4e18905…6b62`; zipalign (4, 16 KB pages) verified. All 1413 ZIP entries are byte-identical to the tested candidate.
- The owner uploaded the recovery kit. The PKCS12 keystore and credentials were extracted into a private tmpfs, the keystore SHA-256 `412d0338…` and certificate `a4e18905…` checked, passwords passed through environment variables only, and every extracted file shredded and the tmpfs unmounted right after signing. No private signing material entered GitHub or the release assets.
- Static comparison with the published 3.7.0 (`1ddd03e9…834e`): same package and certificate, identical 34 permissions, targetSdk 36, ARM 32/64 libraries; versionCode 38000 > 37000.
- Assets re-downloaded from GitHub are byte-identical: APK, `NatureCare-Captain-3.8.0-source.zip` (`git archive` of `37a4ef63`, SHA-256 `31328741dfacbe6dafe1ed11e6ad50f370a3fe646a2bbfe89dc40291b3d96974`), and the checksum and source-commit files (the browser renamed them `SHA256SUMS.3` and `SOURCE_COMMIT.2.txt`; contents are correct).
- Feed commit `10a53ec8ee99d2f5472d3bfe04d35ba4b505ae15` on `android-releases` announces 38000. The raw GitHub feed and `/downloads/latest.json` both serve it; `/downloads/delivery-captain.apk` and the version-and-hash-pinned site URL return the same SHA-256. The app's own `checkReleaseFeeds` against the live feeds offers 3.8.0 to installed 36001 and 37000, and nothing to 38000.
- Not tried: the signed upgrade on a physical Android device.

## Verified 3.9.0 build (published)

- [Captain 3.9.0](https://github.com/louay1992/NatureCare/releases/tag/captain-v3.9.0) is tagged on main `285809dd92feb3153c7734be09350ed6ce288380` (#283), created by the owner from a prefilled link on 9 December 2026. It carries everything merged since 3.8.1, including the five-screen polish, order card swipe and long-press menu header (#281).
- [Build 48218598327](https://github.com/louay1992/NatureCare/actions/runs/48218598327) (workflow_dispatch on main `285809dd`), artifact `16245451523`: unsigned candidate 66,914,324 bytes, SHA-256 `3e38a51b7cd68daad493b6a424c5864a3cdb09989a64d16a039329f493c33c78`, `SOURCE_COMMIT.txt` = `285809dd`.
- Signed `Delivery-Captain-3.9.0.apk` (Claude): 66,927,904 bytes; SHA-256 `228237879770d3d7ae64582cdf9172844fd97fe3fd82c1eb9197e721a1a09294`. apksigner (build-tools 36.0.0, archive SHA-1 `b0b63769…c6fb` checked against Google's index) v2 and v3, one signer, the approved certificate `a4e18905…6b62`; zipalign (4, 16 KB pages) verified. All 1310 non-signature ZIP entries are byte-identical to the tested candidate.
- The owner uploaded the recovery kit. The PKCS12 keystore and credentials were extracted into a private tmpfs, the keystore SHA-256 `412d0338…` and certificate `a4e18905…` checked, passwords passed through environment variables only, and every extracted file shredded and the tmpfs removed right after signing. No private signing material entered GitHub or the release assets.
- Static comparison with the published 3.8.1 (`d1425941…4f74`): same package and certificate, identical 34 permissions, targetSdk 36, ARM 32/64 libraries; versionCode 39000 > 38001.
- Assets re-downloaded from GitHub are byte-identical: APK, `NatureCare-Captain-3.9.0-source.zip` (`git archive` of `285809dd`, SHA-256 `98bb918d67bcf2c24b5be52845e7ed212197a2851adf106254d42ec329f9e160`), and the checksum and source-commit files (the browser renamed them `SHA256SUMS.4` and `SOURCE_COMMIT.3.txt`; contents are correct).
- Feed commit `39c0b99d` on `android-releases` (the owner applied the `latest.json` Claude prepared, byte-for-byte the same content) announces 39000. The raw GitHub feed and `https://web.nature-care.net/downloads/latest.json` both serve it, and `/downloads/delivery-captain.apk` returns SHA-256 `22823787…9294`.
- Not tried: the signed upgrade on a physical Android device.
