#!/usr/bin/env bash
# Waits until the Android emulator of a device job has started and reaches the server on the runner.
# An emulator reports its boot some seconds before its network is up, and now and then its network never comes up: a
# journey that began then signed in without a connection and failed although the server was running. So the wait asks the
# server from the phone, and turns the phone's network off and on when no answer comes. When that does not help either, a
# fresh emulator takes its place, once (start-emulator.sh).
set -euo pipefail

port="${1:-54321}"
boot() {
  timeout 180 adb wait-for-device
  for attempt in $(seq 1 100); do
    if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then adb shell getprop ro.build.version.release; return 0; fi
    sleep 4
  done
  echo '::error::The emulator did not finish its start.'
  return 1
}
boot

if ! adb shell 'command -v nc' >/dev/null 2>&1; then
  echo '::warning::This Android has no nc, so the way to the server is not checked.'
  exit 0
fi

# Any HTTP answer will do. The input stays open for a moment, because a proxy may drop a request whose sender has gone.
reaches() {
  answer="$(timeout 15 adb shell "(printf 'GET /auth/v1/health HTTP/1.0\r\nHost: 10.0.2.2\r\n\r\n'; sleep 2) | nc -w 5 10.0.2.2 $port" 2>/dev/null | head -n 1 | tr -d '\r' || true)"
  [[ "$answer" == HTTP/* ]]
}
answers() {
  for round in 1 2 3; do
    for attempt in $(seq 1 10); do
      if reaches; then echo "The emulator reaches the server (round $round, attempt $attempt): $answer"; return 0; fi
      sleep 2
    done
    if [[ "$round" == 3 ]]; then return 1; fi
    echo "No answer from the server in round $round: the phone's network is turned off and on."
    adb shell 'svc wifi disable; svc data disable' || true
    sleep 3
    adb shell 'svc wifi enable; svc data enable' || true
  done
}
if answers; then exit 0; fi
echo '::warning::The network of this emulator never came up. A fresh one takes its place.'
adb shell 'ip route; ip addr show' || true
bash "$(dirname "$0")/start-emulator.sh" --again
boot
if answers; then exit 0; fi
# The journey itself decides: this line only names the likely cause of what fails after it.
echo '::warning::The emulator got no answer from the server on the runner. The journey goes on.'
adb shell 'ip route; ip addr show' || true
