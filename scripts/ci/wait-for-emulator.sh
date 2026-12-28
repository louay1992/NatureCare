#!/usr/bin/env bash
# Waits until the Android emulator of a device job has started and reaches the server on the runner.
# An emulator reports its boot some seconds before its network is up, and now and then its network never comes up: a
# journey that began then signed in without a connection and failed although the server was running. So the wait asks the
# server from the phone, and turns the phone's network off and on when no answer comes.
set -euo pipefail

port="${1:-54321}"
timeout 180 adb wait-for-device
booted=''
for attempt in $(seq 1 100); do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then booted=1; break; fi
  sleep 4
done
if [[ -z "$booted" ]]; then echo '::error::The emulator did not finish its start.'; exit 1; fi
adb shell getprop ro.build.version.release

if ! adb shell 'command -v nc' >/dev/null 2>&1; then
  echo '::warning::This Android has no nc, so the way to the server is not checked.'
  exit 0
fi

# Any HTTP answer will do. The input stays open for a moment, because a proxy may drop a request whose sender has gone.
reaches() {
  answer="$(timeout 15 adb shell "(printf 'GET /auth/v1/health HTTP/1.0\r\nHost: 10.0.2.2\r\n\r\n'; sleep 2) | nc -w 5 10.0.2.2 $port" 2>/dev/null | head -n 1 | tr -d '\r' || true)"
  [[ "$answer" == HTTP/* ]]
}
for round in 1 2 3; do
  for attempt in $(seq 1 10); do
    if reaches; then echo "The emulator reaches the server (round $round, attempt $attempt): $answer"; exit 0; fi
    sleep 2
  done
  if [[ "$round" == 3 ]]; then break; fi
  echo "No answer from the server in round $round: the phone's network is turned off and on."
  adb shell 'svc wifi disable; svc data disable' || true
  sleep 3
  adb shell 'svc wifi enable; svc data enable' || true
done
# The journey itself decides: this line only names the likely cause of what fails after it.
echo '::warning::The emulator got no answer from the server on the runner. The journey goes on.'
adb shell 'ip route; ip addr show' || true
