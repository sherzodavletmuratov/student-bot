#!/usr/bin/env bash
# Local backup of the database (Supabase Free has no automatic backups).
# Usage: DB_URL='postgresql://...' ./scripts/backup.sh
# DB_URL: Dashboard -> Connect -> connection string. Keep it out of git.
# Run it on your own computer; backups/ is git-ignored. Do NOT run it in a public
# repo's GitHub Actions: artifacts of public repos are downloadable by others.
set -euo pipefail
: "${DB_URL:?}"
mkdir -p backups
out="backups/vazifa-$(date +%Y%m%d-%H%M).sql"
pg_dump "$DB_URL" --no-owner --schema=public --data-only --inserts > "$out"
echo "Saved $out ($(wc -c < "$out") bytes)"
