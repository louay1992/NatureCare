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

- Merged in PR #52 at main `95b2253e93b8c9d6aad0fc64c3989990f46e444c`; CI run `46360257247` on `fb3ca16` (all checks green). The `apps/captain` tree (`0cfc986`) is identical on main.
- Unsigned candidate SHA-256 `c175cbe96a627068ebf92d04d5b020e27f8eb6bf7a43fd378f4d63700d3963d3`.
- Signed `Delivery-Captain-3.2.0.apk` SHA-256 `53a1b826ad482adb3d63dd93bbae78381bbb372e6e99ec70fedccb6ded382e4a`, v2 + v3, identity `a4e18905…6b62`; keystore `412d0338…` checked, plaintext shredded.
- 3.2.0 / 32000 over 3.0.0 / 30000: same package, certificate, minSdk and ABIs; identical 33 permissions and 27 components.
