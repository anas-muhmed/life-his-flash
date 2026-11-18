#!/bin/sh
set -eu
workspace=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)
profile="$workspace/work/lifehis-slice1/department-demo"
client="$workspace/work/ceo-db-query/client"
if [ ! -r "$profile/data/postmaster.pid" ] || [ ! -r "$profile/reader.pgpass" ]; then
  printf '%s\n' 'Start the Department demo and configure its read-only account first.' >&2
  exit 1
fi
port=$(sed -n '4p' "$profile/data/postmaster.pid")
export PGPASSFILE="$profile/reader.pgpass"
export LD_LIBRARY_PATH="$client/usr/lib/x86_64-linux-gnu"
exec "$client/usr/lib/postgresql/18/bin/psql" -X -w \
  -h 127.0.0.1 -p "$port" -d postgres -U lifehis_department_reader "$@"
