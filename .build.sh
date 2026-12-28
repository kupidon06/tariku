#!/usr/bin/env bash
# Alias vers build.sh (déploiement production TARIKU).
exec "$(dirname "$0")/build.sh" "$@"
