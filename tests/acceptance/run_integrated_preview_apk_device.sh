#!/usr/bin/env bash
set -euo pipefail
app="$1"
test "$app" = marketer || test "$app" = captain
repo_root=/home/expo/workingdir/build
if [[ ! -f "$repo_root/tests/acceptance/integrated_preview_apk_device.py" ]]; then
  test_script=$(find /home/expo/workingdir -path '*/tests/acceptance/integrated_preview_apk_device.py' -print -quit)
  test -n "$test_script"
  repo_root=$(dirname "$(dirname "$(dirname "$test_script")")")
fi
report="$PWD/integrated-preview-device-report"
mkdir -p "$report"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
manager="$ANDROID_HOME/cmdline-tools/latest/bin"
"$manager/sdkmanager" --install 'system-images;android-35;google_apis;x86_64' 'emulator' >/dev/null
export ANDROID_USER_HOME="$PWD/preview-android-user"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$manager/avdmanager" create avd --name integratedpreview --package 'system-images;android-35;google_apis;x86_64'
if [[ ! -s "$ANDROID_AVD_HOME/integratedpreview.ini" ]]; then
  ini=$(find "$HOME" "$PWD" -type f -name integratedpreview.ini -print -quit)
  test -n "$ini"
  export ANDROID_AVD_HOME="$(dirname "$ini")"
fi
adb start-server
"$ANDROID_HOME/emulator/emulator" -avd integratedpreview -no-window -noaudio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 > "$report/emulator.txt" 2>&1 &
emulator_pid=$!
trap 'kill "$emulator_pid" 2>/dev/null || true' EXIT
timeout 180 adb wait-for-device
for attempt in $(seq 1 90); do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
  sleep 3
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1
python3 "$repo_root/tests/acceptance/integrated_preview_apk_device.py" "$repo_root/docs/verification/$app-integrated-preview-device-target.json" "$report" "$2" "$3"
