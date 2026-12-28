#!/usr/bin/env bash
# Waits until the Android emulator of a device job has started and reaches the server on the runner.
# An emulator reports its boot some seconds before its network is up: a journey that began then signed in without a
# connection and failed although the server was running.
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

# Any HTTP answer will do. The input stays open for a moment, because a proxy may drop a request whose sender has gone.
for attempt in $(seq 1 30); do
  answer="$(timeout 15 adb shell "(printf 'GET /auth/v1/health HTTP/1.0\r\nHost: 10.0.2.2\r\n\r\n'; sleep 2) | nc -w 5 10.0.2.2 $port" 2>/dev/null | head -n 1 | tr -d '\r' || true)"
  if [[ "$answer" == HTTP/* ]]; then echo "The emulator reaches the server (attempt $attempt): $answer"; exit 0; fi
  sleep 2
done
# The journey itself decides: this line only names the likely cause of what fails after it.
echo '::warning::The emulator got no answer from the server on the runner. The journey goes on.'
adb shell 'ip route; ip addr show' || true
