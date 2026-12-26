#!/bin/sh
set -eu

load_better_sqlite3() {
    node <<'EOF'
const Database = require("better-sqlite3")
const db = new Database(":memory:")
const row = db.prepare("select 1 as ok").get()
if (!row || row.ok !== 1) {
    throw new Error("better-sqlite3 in-memory query failed")
}
db.close()
EOF
}

if load_better_sqlite3; then
    exit 0
fi

echo "better-sqlite3 did not load for Node after install. Fetching the Node prebuild."
npm rebuild better-sqlite3
load_better_sqlite3
