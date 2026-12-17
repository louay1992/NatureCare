#!/usr/bin/env bash
# Dependency setup only. Never retry a test, a payment or a release.
set -euo pipefail

retry_download() {
  local attempt rc
  for attempt in 1 2 3; do
    if "$@"; then return 0; else rc=$?; fi
    if (( attempt == 3 )); then return "$rc"; fi
    echo "::warning::Dependency setup failed (exit $rc, attempt $attempt/3). Retrying the download." >&2
    sleep $((attempt * 5))
  done
}

android_sdk() {
  local api=$1 sdk=${ANDROID_HOME:?} packages=()
  local image="system-images;android-$api;google_apis;x86_64"
  local system="$sdk/system-images/android-$api/google_apis/x86_64/system.img"
  # Hosted runners often have a healthy emulator already. Asking sdkmanager
  # for 'emulator' unconditionally instead downloads the latest update on every job.
  timeout 20 "$sdk/emulator/emulator" -version >/dev/null 2>&1 || packages+=(emulator)
  "$sdk/platform-tools/adb" version >/dev/null 2>&1 || packages+=(platform-tools)
  [[ -s "$system" ]] || packages+=("$image")
  if (( ${#packages[@]} )); then
    # Fresh SDK metadata/cache per attempt. sdkmanager still verifies its own archives.
    local temp
    temp=$(mktemp -d "${RUNNER_TEMP:?}/nc-sdk.XXXXXXXX") || return 1
    ANDROID_USER_HOME="$temp" timeout 300 "$sdk/cmdline-tools/latest/bin/sdkmanager" --install "${packages[@]}" >/dev/null || return $?
  fi
  [[ -s "$system" ]] && "$sdk/platform-tools/adb" version >/dev/null &&
    timeout 20 "$sdk/emulator/emulator" -version >/dev/null
}

# Use only the hosted image's signed Ubuntu indexes for runtime libraries. A third
# party returning 403 must not prevent apt from installing Ubuntu libraries.
# Restrict the apt options to this process and keep package verification on.
ubuntu_sources() {
  local source
  for source in /etc/apt/sources.list.d/ubuntu.sources /etc/apt/sources.list; do
    if [[ -s $source ]] && grep -Eq '^(URIs:|deb )' "$source"; then printf '%s\n' "$source"; return; fi
  done
  echo 'No Ubuntu source list on the runner' >&2
  return 1
}
android() {
  [[ $1 =~ ^3[0-5]$ ]] || return 2
  # QEMU links libpulse even for -version and -noaudio. Fix the host before
  # probing the SDK so a loader error never triggers an emulator download.
  local source opts probe='import ctypes; ctypes.CDLL("libpulse.so.0")'
  if ! python3 -c "$probe" 2>/dev/null; then
    echo "Installing libpulse0 for Android Emulator"
    source=$(ubuntu_sources)
    opts=(-o "Dir::Etc::sourcelist=$source" -o Dir::Etc::sourceparts=- -o Acquire::Retries=3)
    retry_download sudo apt-get "${opts[@]}" update -qq
    retry_download sudo apt-get "${opts[@]}" install -y -qq --no-install-recommends libpulse0
    python3 -c "$probe" || { echo "::error::Cannot load libpulse.so.0 after installing libpulse0" >&2; return 1; }
  fi
  retry_download android_sdk "$1"
}
browser() {
  local engine=$1 pw=./node_modules/.bin/playwright source conf
  case "$engine" in chromium|webkit|firefox) ;; *) return 2;; esac
  [[ -x "$pw" ]] || { echo "Missing local Playwright in $PWD" >&2; return 1; }
  if ! "$pw" install-deps --dry-run "$engine" >/dev/null; then
    source=$(ubuntu_sources)
    conf=$(mktemp "${RUNNER_TEMP:?}/nc-apt.XXXXXXXX")
    printf 'Dir::Etc::sourcelist "%s";\nDir::Etc::sourceparts "-";\nAcquire::Retries "3";\n' "$source" >"$conf"
    retry_download sudo env APT_CONFIG="$conf" "$(command -v node)" "$(readlink -f "$pw")" install-deps "$engine"
  fi
  retry_download "$pw" install "$engine"
}

case "${1:-}" in
  android) android "${2:?API level required}" ;;
  browser) browser "${2:?browser required}" ;;
  postgres|recovery)
    # Reuse an installed PostgreSQL 17 in the test wrapper. When needed, get
    # v17 from the signed PGDG repository without letting unrelated apt
    # indexes on hosted runners invalidate the update.
    source=$(ubuntu_sources)
    parts=$(mktemp -d "${RUNNER_TEMP:?}/nc-sources.XXXXXXXX")
    retry_download curl --fail --silent --show-error --max-time 35 https://www.postgresql.org/media/keys/ACCC4CF8.asc -o "$parts/pgdg.asc"
    fingerprint=$(gpg --batch --show-keys --with-colons "$parts/pgdg.asc" | awk -F: '$1=="fpr"{print $10;exit}')
    [[ $fingerprint == B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8 ]] || exit 1
    sudo install -m 0644 "$parts/pgdg.asc" /usr/share/keyrings/nc-pgdg.asc
    rm "$parts/pgdg.asc"
    echo 'deb [signed-by=/usr/share/keyrings/nc-pgdg.asc] https://apt.postgresql.org/pub/repos/apt noble-pgdg main' >"$parts/pgdg.list"
    opts=(-o "Dir::Etc::sourcelist=$source" -o "Dir::Etc::sourceparts=$parts" -o Acquire::Retries=3)
    packages=(postgresql-17)
    if [[ $1 == recovery ]]; then packages+=(python3-psycopg2 python3-boto3 python3-cryptography age); fi
    retry_download sudo apt-get "${opts[@]}" update -qq
    retry_download sudo apt-get "${opts[@]}" install -y -qq "${packages[@]}" ;;
  *) exit 2 ;;
esac
