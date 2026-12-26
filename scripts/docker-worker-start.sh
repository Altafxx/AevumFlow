#!/bin/sh
set -eu

worker="${1:-}"
case "$worker" in
    encode)
        entry="src/workers/run-encode.ts"
        ;;
    thumbnail)
        entry="src/workers/run-thumbnail.ts"
        ;;
    *)
        echo "Usage: $0 <encode|thumbnail>" >&2
        exit 1
        ;;
esac

if [ -z "${DATABASE_URL:-}" ]; then
    export DATABASE_URL="file:/data/sqlite/data.db"
fi

if [ -z "${NEXTAUTH_SECRET:-}" ]; then
    secret_file="/data/sqlite/.nextauth-secret"
    tries=0
    while [ ! -s "$secret_file" ] && [ "$tries" -lt 30 ]; do
        tries=$((tries + 1))
        sleep 1
    done
    if [ -s "$secret_file" ]; then
        export NEXTAUTH_SECRET="$(cat "$secret_file")"
    fi
fi

exec node --import ./scripts/register-alias.mjs "$entry"
