#!/usr/bin/env bash
# Starts the lab (README.md) with fresh synthetic data and prints one JSON line. Options: --customer <dist>,
# --seller <dist>, --port 8790, --seller-port 8791, --rebuild (ignore the cached database).
exec node "$(dirname "$0")/lab.cjs" up "$@"
