#!/bin/sh
set -eu

default_url="file:/data/sqlite/data.db"

if [ -z "${DATABASE_URL:-}" ]; then
    export DATABASE_URL="$default_url"
    echo "DATABASE_URL is not set. Using ${DATABASE_URL}."
else
    echo "Using DATABASE_URL from the environment."
fi

url=${DATABASE_URL#file:}
url=${url%%\?*}

case "$url" in
    ///*)
        db=${url#//}
        ;;
    /*)
        db=$url
        ;;
    *)
        db="/app/prisma/${url#./}"
        ;;
esac

mkdir -p "$(dirname "$db")" /data/sqlite

if [ -d "$db" ]; then
    if [ -z "$(ls -A "$db")" ]; then
        rmdir "$db"
    else
        echo "Database path ${db} is a directory, so SQLite cannot open it." >&2
        exit 1
    fi
fi

if [ ! -f "$db" ]; then
    echo "No database file found at ${db}. Creating it and applying migrations."
else
    echo "Database file found at ${db}."
fi

if [ -x /opt/prisma/node_modules/.bin/prisma ]; then
    NODE_PATH=/opt/prisma/node_modules /opt/prisma/node_modules/.bin/prisma migrate deploy
else
    npx prisma migrate deploy
fi

if [ -f /app/server.js ]; then
    if [ -z "${NEXTAUTH_SECRET:-}" ]; then
        secret_file="/data/sqlite/.nextauth-secret"
        if [ ! -s "$secret_file" ]; then
            (umask 077 && openssl rand -base64 32 > "$secret_file")
        fi
        export NEXTAUTH_SECRET="$(cat "$secret_file")"
    fi
    exec node /app/server.js
fi

exec npm run start
