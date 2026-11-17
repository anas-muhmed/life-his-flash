# Administration foundation · Engineering log

## Scope

Migration 004 adds Service Center, existing Department/Service FK destinations and reusable database audit metadata. The editor supports list/search/paging, validated add/edit and dependency-safe activation. It uses the existing Fastify session, a scoped IT Admin role, typed repository and PostgreSQL. The Department Master editor and the other cards remain deferred. [Source audit](../../ADMINISTRATION_SOURCE_AUDIT.md) · [Architecture](../../ADMINISTRATION_ARCHITECTURE.md)

## Verification

Synthetic data, PostgreSQL and Chrome. See [raw test output](test-run.txt) and [Chrome screen](service-centers.png).

- Two independent IT Admin sessions exercised creation, search, edit, duplicate conflict, deactivation, reactivation and reload persistence. Reception could not open the editor. Independent Branch access and code reuse were covered at the API.
- Database assertions cover all metadata columns, before and after locations, stable creation fields, UTC, socket-peer attribution, request and transaction IDs, append-only privileges, and failed-history rollback. The untrusted forwarded header had no effect.
- A named, non-owner support principal wrote directly with a limited grant. Its history retained the database principal and network peer, and ignored a spoofed application-context setting. The role was denied the ability to disable the history trigger.
- The upgrade rehearsal starts with existing registrations at migration 002, applies 003 and 004, checks the original token order and mobile index, and confirms unknown actor/IP remain null. Registration and scheduling rerun with metadata enabled. The registration regression now requires 13 SQL calls because the HTTP attribution context adds one call. Prior benchmark artifacts remain versioned as originally measured.
- The first Chrome run revealed an accessible-name issue on the Type select. It was resolved with an explicit label. One overlapping test run saw a checksum change on in-progress migration 004. No shared database was involved. Reproduction below starts clean.

~~~sh
npm ci
HIS_ADMIN_SCREENSHOT="$PWD/docs/evidence/administration/service-centers.png" npm test
node bench/administration.mjs > ../work/administration-benchmark.json
~~~

## Performance

The benchmark ran on a disposable database with a matched trigger-on/trigger-off edit workload and both arms retained metadata stamping. Connection pool, database, authorization, target row and payload size were held constant. No existing Slice 1 or Slice 2 performance artifact was overwritten. The control only isolates history snapshot overhead. [Raw samples and query plans](benchmark.json)

Local environment was Linux on an Intel i5-6300U with 8.2 GB RAM, Node v24.22.1 and PostgreSQL 18.6 with synchronous commit. The fixture had 305 centers across two facilities, including 300 matching the search. The client used one closed-loop staff session and measured the whole response.

| Workload | Sample count | Median of run p95 values | SQL calls/request |
|---|---:|---:|---:|
| Filtered list and totals | 90 | 14.74 ms | 3 |
| Edit with metadata only | 72 | 15.08 ms | 6 |
| Edit with metadata and history | 72 | 19.42 ms | 6 |

Within matched pairs, the history arm p95 was lower once and higher twice. The median-of-runs difference was +4.33 ms using unrounded values. This is a short local estimate and is not a stable overhead guarantee. Each history-enabled arm produced 32 events including warmups. The list plan executed in 1.268 ms and the totals plan in 0.147 ms. These are individual EXPLAIN observations. The included JSON has p50/p95/p99, per-request timings, PostgreSQL settings, query plans and buffer counters.

## Engineering contribution and limits

Implemented typed, facility-scoped master management with database-enforced history and transaction-stamped metadata. Demonstrated atomic rollback on history failure and traced named SQL support writes separately from application staff. These are synthetic local results. No hours, production adoption, or ROI are inferred. Release gates include a trusted proxy configuration if original client IP is required, privileged-access operational controls, approved retention, and the company's legacy mappings.

[CEO update](CEO_UPDATE.md) · [Owner walkthrough](../../learn/ADMINISTRATION_SERVICE_CENTER.md) · [Versioned migration](../../../db/migrations/004_administration_audit.sql)
