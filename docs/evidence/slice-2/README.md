# Slice 2 acceptance and evidence

[OBSERVED] Slice 2 passed local synthetic acceptance. The app supports dated doctor availability, booking, cancellation, check-in and consultant-scoped token actions on TypeScript, Fastify and PostgreSQL. Tests use generated fixture identities. This evidence covers Slice 2 on the local host. [Owner walkthrough](../../learn/SLICE_2_OWNER_BRIEFING.md) · [Chrome audit](UI_INTERACTION_AUDIT.md)

## Reproduced failure and remediation

The v14 handler probe ran first with two staged stale selections for one DR01 slot on 2026-11-14. Both persisted into the demo's local state as Booked. The reproduction used direct handler calls in one isolated Chrome context. The original demo has no server or database baseline. [Raw v14 probe](handler-probes.json)

| Check | [OBSERVED] result |
|---|---|
| Same slot opened by two different staff accounts | One booking returned HTTP 201 and one returned 409 SLOT_TAKEN through both API and Chrome. A direct runtime-role duplicate insert returned PostgreSQL SQLSTATE 23505 for `appointments_active_slot`. |
| Independent same-appointment arrivals | Both HTTP requests returned 200. One created the chain and one replayed it. Encounter, OP visit and token IDs matched. Database counts were one of each. Chrome replay after reload returned the same token. |
| Failed write | A fixture-only CHECK forced the check-in event insert to fail. The appointment stayed Booked and zero encounter/visit/token rows remained for it. A later retry succeeded. |
| Cancellation | Repeat cancellation kept one audit event and preserved the old row. A replacement could claim the slot. Check-in and cancellation against one appointment yielded one 200 and one 409. |
| Facility and role scope | Cross-facility appointment/slot/token references returned 404; disallowed observers received 403. Stale authenticated staff context returned 409. |
| Queue lifecycle | A stale revision returned 409. Skip changed wait order, Call next checked the first candidate, and competing calls could not start two Called tokens in the same lane. Done changed only the selected token. |
| Existing database | Rehearsed 003 against a disposable database at 001/002 with prior registrations. Token IDs, status, code, issue times, order, and the mobile index were preserved. Re-running the migration runner was safe. |
| Full regression | 22 test results passed including inherited Slice 1 browser, database and API tests. Two tab expectations now check the live panels. [Test log](test-run.txt) |

## Architecture and migration

`GET /api/v1/op/schedule` returns facility-date boundaries, dated slots and that day's appointment list. `POST /api/v1/op/appointments` uses a scoped UUID request key. Subroutes `/:id/cancel` and `/:id/check-in` lock the same appointment row. The token queue is read through `GET /api/v1/op/queue`; `POST /api/v1/op/queue/actions` checks consultant/day, token ID and revision before committing a change. Existing staff session validation determines facility and permissions for every request. A stale screen can display old availability; the database decides whether a write can commit.

Migration 003 adds `consultant_days`, `schedule_slots`, `appointments`, `appointment_events` and `op_queue_events`. It adds the optional unique appointment link to encounters and revision/order to existing tokens. Foreign keys enforce facility, patient, provider and day consistency. Appointment live-capacity indexes enforce invariants on writes. Queue actions serialize within a facility/doctor/day via a PostgreSQL transaction lock; the one-Called rule is enforced by the service through that lock. Runtime history privileges allow append/read. Legacy names and production writer compatibility remain pending. [Migration](../../../db/migrations/003_op_scheduling.sql) · [Model](../../data-model.md) · [Legacy plan](../../legacy-integration-plan.md)

## Reproduce

From the repository root with Node.js 24, a local PostgreSQL-supported Linux host, and Chrome:

~~~sh
npm ci
HIS_CHROME=/usr/bin/google-chrome npm test
mkdir -p ../work/slice-2-run
node bench/scheduling.mjs > ../work/slice-2-run/benchmark.json
HIS_SCHEDULING_SCREENSHOTS="$PWD/../work/slice-2-run" node --test tests/scheduling-browser.test.mjs
~~~

Re-run the v14 probe in two terminals. Use isolated scratch output.

~~~sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory reference
~~~

~~~sh
HIS_AUDIT_OUT="$PWD/../work/slice-2-run" node docs/evidence/tools/probes.cjs
~~~

Original reference and Slice 1 anchors were checked against `2f3fb70`.

~~~sh
git diff --exit-code 2f3fb70 -- reference docs/evidence/slice-1 docs/evidence/slice-1-acceptance db/migrations/001_foundation.sql db/migrations/002_mobile_lookup.sql
sha256sum 'reference/LIFE-HIS-Flash (9).html'
~~~

## Performance baseline

Captured 2026-11-16T10:37:31.626Z on local Linux, kernel 7.0.0-43-generic, Intel(R) Core(TM) i5-6300U CPU @ 2.40GHz, 4 logical CPUs, 8,196,526,080 bytes host RAM, Node v24.22.1, npm 11.19.1 and PostgreSQL 18.6. PostgreSQL ran over loopback with 128 MiB shared buffers, synchronous commit enabled and 40 max connections. API pool max was 10. Fastify and the Node HTTP driver shared a process. The process peak RSS measured 198,524 KiB, and CPU counters for the workload were 1,437,550 µs user and 144,942 µs system. PostgreSQL process CPU and RSS were out of scope. The measured implementation is pinned by the source manifest. [Raw samples, settings, SQL and EXPLAIN plans](benchmark-raw.json) · [Source manifest](source-manifest.sha256)

The fixture comprised 27 patients (3 base and 24 added), 56 dated roster rows and 224 slots across two facilities. The run used all 12 same-day open slots at Main Campus, producing 15 appointment history rows, 30 appointment events, 12 encounters, 12 visits, 12 tokens and 24 queue events. It warmed with 12 dated GETs. The 1- and 2-worker schedule GET scenarios each ran three independent blocks of 24 closed-loop requests per worker on the same populated disposable database. Latency spans fetch and JSON decode. Nearest-rank percentiles at these sample sizes describe this run; the write p99 is often the largest sample.

| Workers / run | Requests | HTTP p50 / p95 / p99 ms | Driver DB p50 / p95 / p99 ms | Calls/request | req/s |
|---|---:|---|---|---:|---:|
| 1 / 1 | 24 | 5.034/6.158/9.179 | 5.047/6.044/8.889 | 4 | 188.493 |
| 1 / 2 | 24 | 5.275/5.685/5.900 | 5.134/6.081/6.761 | 4 | 193.110 |
| 1 / 3 | 24 | 5.061/6.612/7.622 | 5.108/7.023/7.354 | 4 | 187.689 |
| 2 / 1 | 48 | 6.395/10.820/24.001 | 6.543/10.599/23.493 | 4 | 265.176 |
| 2 / 2 | 48 | 6.371/8.559/9.571 | 6.615/9.660/10.408 | 4 | 297.034 |
| 2 / 3 | 48 | 6.441/9.038/11.464 | 6.778/10.171/11.492 | 4 | 290.319 |

| Operation | Requests | HTTP p50 / p95 / p99 ms | Driver DB p50 / p95 / p99 ms | Calls/request |
|---|---:|---|---|---:|
| Booking winner · 201 | 12 | 11.187/28.373/28.373 | 8.328/20.807/20.807 | 10 |
| Contested slot · 409 | 12 | 12.063/29.568/29.568 | 9.108/24.075/24.075 | 8 |
| New check-in · 200 | 12 | 10.469/15.938/15.938 | 8.190/12.182/12.182 | 10 |
| Check-in replay · 200 | 12 | 12.346/18.604/18.604 | 10.407/16.217/16.217 | 5 |
| Cancel · 200 | 3 | 7.336/8.912/8.912 | 5.609/6.496/6.496 | 7 |
| Queue Call next / Done · 200 | 24 | 7.649/13.523/13.703 | 5.754/10.241/11.310 | 8, 10 |

Schedule responses were 6,095 bytes of JSON in the two-worker test. Across 216 measured reads and 75 measured write responses there were zero unexpected responses, including exactly 12 expected booking conflicts. Setup, replacements and warmup are outside the table. Write timings come from interleaved races and short serial actions. The raw write rates are group-envelope counts, so the table uses throughput only for the single-endpoint read groups.

PostgreSQL ran the exact roster and day-list repository SQL under `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` after `ANALYZE`. A third probe used the exact live-slot predicate on `appointments`. The raw evidence contains the bind values and counters.

| Query | Top node | SQL execution ms | Shared hit / read blocks |
|---|---|---:|---|
| Roster and slot occupancy | Sort | 0.636 | 10 / 0 |
| Appointments for facility/day | Sort | 0.226 | 5 / 0 |
| Live slot lookup probe | Seq Scan | 0.048 | 1 / 0 |

The live-slot lookup used a sequential scan on 15 history rows. The unique index still rejected competing writes, independently of the planner's read choice. The SQL and HTTP measurements use different scopes. HTTP includes session verification, several query calls, transaction/lock waits on writes, response generation and loopback transport. The driver sum includes pool or socket waits and counts overlapping DB calls in full. EXPLAIN times one warm statement; subtracting it from an HTTP percentile cannot attribute the gap. This workload establishes the first correct backend baseline. Further performance tuning would need a stronger workload or an observed bottleneck, so there is no optimization delta. Larger historical datasets, production traffic and regional services remain unverified.

## Open decisions and known limits

[CLIENT DECISION] Confirm appointment windows and capacity, availability editing and rescheduling/leave authority, no-shows and early/late arrival, production roles, queue priorities, and charging/notification policy. The implementation uses a 14-day synthetic roster and unit capacity, with same-date check-in while roster is open. The default queue and daily schedule require refresh to see another browser's writes. The queue read is capped at 50 rows. The appointment list has no pagination; high-volume days have not been measured. The test suite uses headless Chrome and does not exercise a physical printer. Legacy compatibility remains pending. [Client decision record](../../BUSINESS_RULES_AND_GAPS.md) · [Risk tracker](../../RISK_REGRESSION_TRACKER.md)

[OBSERVED] The action inventory retains 311 v14 actions; this slice records 13 actions as locally verified, six as deferred and one as partial in the affected rows. [Parity CSV](../../prototype-action-parity.csv) · [Resume evidence and disclosure scope](../../career/ENGINEERING_IMPACT.md)

Slice 3 awaits authorization.
