#!/usr/bin/env bash
# Starts the emulator «acceptance» of a device job in the background: start-emulator.sh [its own options, such as -memory 4096].
# «start-emulator.sh --again» ends the one that runs and starts a fresh one with the same options and an empty disk: for
# wait-for-emulator.sh, when its network never comes up.
set -euo pipefail

: "${ANDROID_HOME:?}" "${RUNNER_TEMP:?}"
export ANDROID_USER_HOME="$RUNNER_TEMP/android-user" ANDROID_AVD_HOME="$RUNNER_TEMP/android-user/avd"
kept="$RUNNER_TEMP/emulator.options"
fresh=()
if [[ "${1:-}" == --again ]]; then
  mapfile -t options < "$kept"
  adb emu kill || true
  for attempt in $(seq 1 30); do pgrep -f 'qemu-system.*-avd acceptance' >/dev/null || break; sleep 1; done
  pkill -9 -f 'qemu-system.*-avd acceptance' || true
  # What a killed emulator leaves behind says that the disk is in use.
  find "$ANDROID_AVD_HOME/acceptance.avd" -name '*.lock' -prune -exec rm -rf {} +
  mv "$RUNNER_TEMP/emulator.log" "$RUNNER_TEMP/emulator-first.log" || true
  fresh=(-wipe-data)
else
  options=("$@")
  printf '%s\n' "${options[@]}" > "$kept"
fi
nohup "$ANDROID_HOME/emulator/emulator" -avd acceptance -no-window -noaudio -no-boot-anim -no-snapshot -gpu swiftshader_indirect "${options[@]}" "${fresh[@]}" > "$RUNNER_TEMP/emulator.log" 2>&1 &
