# NatureCare Supervisor signing identity

Release identity of «مشرفة NatureCare», created with the owner's explicit authorization on 13 December 2026 (a new key
for this app, separate from the marketer's).

- Package: `net.naturecare.supervisor`
- Alias: `naturecare-supervisor-release-2026` (PKCS12, RSA 4096, SHA256withRSA, valid 30 years)
- Certificate: `CN=NatureCare Supervisor, O=NatureCare, C=SY`
- Certificate SHA-256: `949e144dfc1db432e2a8658234bf8b3a1d2cd9be78f43ff23e76b53c9f6be1bd`
- Public key SHA-256: `53a971350267b30115f555a167ebc079e14c8f1a7dcb4f85582c2ab735c18f8e`

Use this same identity for every following supervisor release, and always raise versionCode. Do not create another key
because a temporary workspace is gone. Private key material and passwords must never enter this public repository,
GitHub Actions or release assets.

The key was generated in a private tmpfs directory of the signing session and never written to disk or GitHub. The
owner received two files to keep in two different private places:

- `NatureCare-Supervisor-Signing-2026-12-13.tar.age` (SHA-256 `6e11783791cabbc12915d602711fcf4487fdfc04fa4e36226fef1cca1b6570b5`):
  the keystore, its alias and password, the public certificate, signing commands and `SHA256SUMS`, encrypted with age.
- `NatureCare-Supervisor-Recovery.agekey`: the age identity that opens it (`age -d -i NatureCare-Supervisor-Recovery.agekey
  NatureCare-Supervisor-Signing-2026-12-13.tar.age | tar -xf -`).

Decrypting the kit and comparing the keystore's SHA-256 with the original was verified before signing.

The marketer app's in-app updater does not offer marketer releases to this app: `installedVersion` returns `null` for
any certificate other than the marketer's. Supervisor updates are installed by downloading the new release.

## Verified 1.0.0 build

- Source: main `d404303e795b49e3bc99eecd4029172d2f59afa0` (merge of #355). Build run `49150953227` (`supervisor-apk.yml`,
  dispatched on main), whose install jobs passed on Android 11 (API 30) and Android 15 (API 35) against production.
- Unsigned candidate SHA-256: `c5feba4f837b15570e1e4a90a185bb98a1321b46cda0a3b1e8428d0a2c3d6979` (matches the build's own
  `SHA256SUMS`; `SOURCE_COMMIT.txt` names the merge commit).
- Signed `NatureCare-Supervisor-1.0.0.apk`: 92,584,362 bytes; SHA-256
  `5e2a4628846f32bf429ecf9e526ed8ee472b922d16f04539ab9e16d531b915d0`. APK Signature Scheme v2 and v3, one signer, the
  certificate above; zipalign (16 KiB pages) verified. The signed file has the candidate's 1,554 entries with identical
  CRCs and sizes.
- Package/version: `net.naturecare.supervisor`, 1.0.0, versionCode 10000, minSdk 24, targetSdk 36, arm64-v8a,
  armeabi-v7a and x86_64; label «مشرفة NatureCare»; embedded config `updates: {enabled: false}`.
- Source ZIP of the merge commit: SHA-256 `784be39e3b09e1976878d11106b31033dcdda4d6f18ea4e40b31e800e3ab4e1d`.
- Before the official release, on the owner's phone with this signed build (owner's decision, 13 December 2026):
  TalkBack and large text (focus order, usable confirmation controls), choosing a real Google account and returning
  signed in, and a drag that starts over a quantity box on Android 11.
- Published 13 December 2026 by the owner as
  [supervisor-v1.0.0](https://github.com/louay1992/NatureCare/releases/tag/supervisor-v1.0.0) (tag on main
  `d404303e`). The session re-downloaded the asset from GitHub: byte-identical to the signed file, same certificate. The
  release carries the APK only. The phone checks above were not reported back before publication and stay open.
- Updates are manual: the in-app updater (`MarketerUpdater`) only acts for the marketer package signed with the marketer
  certificate, so a supervisor install never offers a `marketer-v*` release.
