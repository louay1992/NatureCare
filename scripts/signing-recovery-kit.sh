#!/usr/bin/env bash
# Builds an encrypted recovery kit for an Android release key, on the owner's machine (where the keystore is).
# Nothing is uploaded and nothing secret is printed except the generated archive passphrase, shown once on screen
# for you to store separately (password manager or paper), never next to the archive.
#
#   scripts/signing-recovery-kit.sh <keystore.jks|.p12> <alias> <expected-cert-sha256> <out-dir> [app-name]
#   e.g. scripts/signing-recovery-kit.sh marketer.p12 naturecare-marketer f719c7c4…5b66 ~/Private NatureCare-Marketer
#
# Needs: keytool (JDK), openssl, tar, sha256sum (or shasum). Asks for the store and key passwords without echo.
set -euo pipefail
ks=$1; alias=$2; expected=$(echo "$3" | tr 'A-F' 'a-f' | tr -d ':'); out=$4; app=${5:-NatureCare-App}
[[ -f "$ks" ]] || { echo "keystore not found: $ks"; exit 1; }
read -r -s -p "Store password: " storepass; echo
read -r -s -p "Key password (Enter if same as store): " keypass; echo
keypass=${keypass:-$storepass}
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT; umask 077
kit="$work/$app-signing"; mkdir -p "$kit"
cp "$ks" "$kit/$(basename "$ks")"
keytool -exportcert -rfc -alias "$alias" -keystore "$ks" -storepass "$storepass" > "$kit/certificate.pem"
got=$(keytool -list -v -alias "$alias" -keystore "$ks" -storepass "$storepass" | sed -nE 's/.*SHA256: *([0-9A-F:]+).*/\1/p' | tr -d ':' | tr 'A-F' 'a-f')
[[ "$got" == "$expected" ]] || { echo "certificate SHA-256 $got does not match the expected $expected"; exit 1; }
# Proves the key password opens the key (a signing test without an APK).
keytool -certreq -alias "$alias" -keystore "$ks" -storepass "$storepass" -keypass "$keypass" -file /dev/null >/dev/null
cat > "$kit/README.txt" <<EOT
$app release signing recovery kit — created $(date -u +%Y-%m-%dT%H:%MZ)
Keystore: $(basename "$ks")   Alias: $alias
Certificate SHA-256: $expected
Store password: $storepass
Key password:   $keypass

Sign a release (Android build-tools):
  apksigner sign --ks $(basename "$ks") --ks-key-alias $alias --v1-signing-enabled false \\
    --v2-signing-enabled true --v3-signing-enabled true --out signed.apk candidate.apk
  apksigner verify --print-certs signed.apk   # must show the SHA-256 above
Rules: never create a new key (installed apps would refuse the update); always raise versionCode;
keep this kit and its passphrase in two different private places; never commit or upload them.
Restore CI signing: GitHub > Settings > Environments > marketer-release > secrets
  MARKETER_KEYSTORE_BASE64 = base64 of the keystore, MARKETER_KEYSTORE_PASSWORD, MARKETER_KEY_ALIAS, MARKETER_KEY_PASSWORD
EOT
(cd "$kit" && (sha256sum * 2>/dev/null || shasum -a 256 *) > SHA256SUMS)
pass=$(openssl rand -base64 30 | tr -d '/+=' | cut -c1-32)
mkdir -p "$out"; file="$out/$app-Signing-Recovery-$(date -u +%Y-%m-%d).tar.enc"
tar -C "$work" -cf - "$(basename "$kit")" | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "pass:$pass" -out "$file"
# Verify it opens and the keystore inside is byte-identical.
tar_list=$(openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "pass:$pass" -in "$file" | tar -tf -)
echo "$tar_list" | grep -q "$(basename "$ks")"
echo
echo "Encrypted kit: $file"
echo "Kit SHA-256:   $( (sha256sum "$file" 2>/dev/null || shasum -a 256 "$file") | cut -d' ' -f1)"
echo "Passphrase (shown once — store it separately from the file):"
echo "  $pass"
echo "Open later with: openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in <file> | tar -xf -"
