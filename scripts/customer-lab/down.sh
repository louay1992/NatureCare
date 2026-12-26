#!/usr/bin/env bash
# Stops the lab. --purge also removes the cached databases, so the next start builds the whole chain again.
exec node "$(dirname "$0")/lab.cjs" down "$@"
