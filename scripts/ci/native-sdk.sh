#!/usr/bin/env bash
# The RN Gradle plugin downloads a missing NDK while configuring *even unit
# tests*. Check the pinned version first and retry only its installer, with
# isolated package state so a truncated archive cannot poison the next attempt.
set -euo pipefail
sdk=${ANDROID_HOME:?}
ndk=27.1.12297006
cmake=3.22.1
valid_ndk() {
  local root=$1/ndk/$ndk
  [[ -x "$root/ndk-build" && -s "$root/source.properties" ]] &&
    grep -Eq '^Pkg\.Revision[[:space:]]*=[[:space:]]*27\.1\.12297006[[:space:]]*$' "$root/source.properties" &&
    timeout 15 "$root/toolchains/llvm/prebuilt/linux-x86_64/bin/clang" --version >/dev/null
}
valid_cmake() {
  local root=$1/cmake/$cmake
  # Google's Linux package reports 3.22.1-g37088a8. Match the exact
  # release followed only by an optional Git build identifier.
  [[ -x "$root/bin/ninja" ]] &&
    timeout 15 "$root/bin/cmake" --version | grep -Ex 'cmake version 3\.22\.1(-g[0-9a-f]{7,40})?' >/dev/null
}
packages=()
valid_ndk "$sdk" || packages+=("ndk;$ndk")
valid_cmake "$sdk" || packages+=("cmake;$cmake")
if (( ! ${#packages[@]} )); then exit 0; fi
# Use sdkmanager with the licenses configured by setup-android. Its normal
# download/verification path remains in force. Only promote a usable install.
stage=$(mktemp -d "${RUNNER_TEMP:?}/nc-native.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
for attempt in 1 2 3; do
  work="$stage/$attempt"
  mkdir -p "$work/home"
  cp -R "$sdk/licenses" "$work/"
  if ANDROID_USER_HOME="$work/home" timeout 300 "$sdk/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$work" --install "${packages[@]}" >/dev/null &&
    { valid_ndk "$sdk" || valid_ndk "$work"; } &&
    { valid_cmake "$sdk" || valid_cmake "$work"; }; then
    for package in "${packages[@]}"; do
      item=${package/;//}
      mkdir -p "$sdk/${item%/*}"
      if [[ -e "$sdk/$item" ]]; then mv "$sdk/$item" "$stage/old-${item%/*}"; fi
      mv "$work/$item" "$sdk/$item"
    done
    valid_ndk "$sdk"
    valid_cmake "$sdk"
    exit 0
  fi
  if ! valid_ndk "$sdk" && ! valid_ndk "$work"; then
    echo "::warning::NDK $ndk is missing or clang did not run." >&2
  fi
  if ! valid_cmake "$sdk" && ! valid_cmake "$work"; then
    echo "::warning::CMake $cmake or Ninja failed validation." >&2
  fi
  rm -rf -- "$work"
  if (( attempt < 3 )); then
    echo "::warning::Native SDK archive or installation invalid ($attempt/3). Retrying with a fresh SDK directory." >&2
    sleep $((attempt * 5))
  fi
done
echo "::error::Failed to install a working NDK $ndk and CMake $cmake after 3 attempts." >&2
exit 1
