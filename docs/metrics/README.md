# Evidence and benchmark protocol

[OBSERVED] Mode 1 captured the original 680,221-byte source, static inventories, Chrome at 1440×1000 with Asia/Kolkata and CDN-loaded styling, route/registration smoke, and focused handler probes. See [baseline artifacts](../evidence/README.md). These demonstrate UI behavior. Mode 1 API/DB timing and optimization deltas were NOT_MEASURED. Slice 1 now has a measured local [search and registration baseline](../evidence/slice-1/README.md). Prototype localStorage timing is incomparable with backend latency.

[PROPOSED] Establish a correct instrumented server pre-optimization baseline in each executable slice. Candidate targets from the master are p95 ≤300 ms routine read and ≤600 ms ordinary write with same-region app/DB and a realistic mixed workload around 50 simultaneous simulated users. These are review targets, not measured numbers or clinical SLAs. Record independent cold and warm experiments.

| ID | Scenario and fixtures | Correctness oracle, then performance |
|---|---|---|
| REG-01 | Patient lookup by exact UHID, normalized mobile and representative name prefix/query, plus search result projections | Correct scoped ordering/cursors with duplicate/shared mobile; SQL count, response bytes, p95 |
| OP-01 | Same-day OP queue and slot contention | One distinct patient wins same single-capacity slot, one token per check-in. Separate expected 409s from failed requests |
| DOC-01 | Workbench summary, vitals and draft/sign | Exact current encounter, stale edits rejected, draft then sign once. Record SQL and payload |
| IP-01 | Bed board, concurrent admit/transfer and reservation | Unique occupancy, reservation and Cleaning snapshots, consistent rate source, no permanent lock saturation |
| FIN-01 | OP quote/post/cancel/refund including retries, IP final vs late charge | Exact-money golden/reconciliation and actual linked samples, no duplicate posting or refund |
| PH-01 | Pharmacy inventory read, FEFO candidate scan, expiry/partial/remainder + contended last lots | No negative/expired issues, exact lot and payment links and consistent leftovers |
| STO-01 | PO → partial GRN with free qty, issue, receipt retry and purchase return | Exact quantity conservation, no duplicate proof, immutable source docs and stable query count |
| LAB-01 | Worklist, draft/validate/release with separate roles | Scoped worklist and explicit clinical result revision, expected denials |
| DASH-01 | Dashboard aggregates and browser page build | Source counts reconcile, intentional eligible scopes, query count and DTO size |

## Planned multi-module harness

[PROPOSED] Starting repeatable load configurations are 10k, 100k and optional 1M synthetic patients plus proportionate generated encounter/order/charge/stock rows, with documented cardinalities, concentration of common names, date span, stock levels and contention fixtures. Record actual rows loaded. Use dedicated fixture account/roles and tokens acquired before load, no credentials in scripts, terminal or artifacts. Run fixture write traffic only on isolated resettable DB. Use approved read-only staging where isolation is unavailable. The following commands name planned interfaces and paths. They are placeholders until their slice implements them.

~~~sh
docker compose up -d postgres
npm run db:migrate
npm run db:seed -- --scenario REG-01 --seed 20261114 --patients 100000
npm run dev:api
k6 run -e BASE_URL=http://127.0.0.1:3000 -e SCENARIO=REG-01 -e VUS=50 -e WARMUP=30s -e DURATION=120s --summary-export raw/REG-01-run1.json bench/his.js
npm run verify:benchmark -- --scenario REG-01
~~~

1. Record baseline and candidate commits, test command/tool versions, hardware CPU/RAM, runtime and DB/pool configuration, timezone/region, dataset seed/counts and use actual network parity. Tag each run before looking at results. Keep scripts and scenario mix fixed. Initial warm repeat profile is 1/10/50 users, 30 seconds warm-up and 120 seconds timed. Repeat at least three independent runs per condition where feasible. Use test cases with authenticated distinct staff and explicit contention barriers in addition to mixed load. Verify fixture resets and equivalent dataset snapshots.
2. First API exposes a safe request correlation ID and timing, error taxonomy and bytes. Capture per endpoint/status p50, p95, p99, throughput, unexpected non-2xx, expected policy/conflict responses separately, DB round trips (instrumented), worst SQL time, request/response size, CPU/RSS and pool saturation/timeouts. No patient identifiers, clinical text, auth tokens or raw production parameters in metric labels, spans or logs.
3. Analyze targeted EXPLAIN (ANALYZE, BUFFERS) on synthetic database. Use representative non-mutating queries or rollback-isolated writes, and pg_stat_statements where permitted. Save plans and explain index tradeoffs. Record frontend production raw/compressed asset sizes, transfer and interaction timing with same viewport, browser, network and cache settings. Save screenshots and tests. Report actual pool/CPU limits.
4. Export each run, assertion results, commands, config and plans under an experiment-specific evidence path. Compute median of per-run percentile results and range, report sample count and uncertainty. Compute reduction as (before minus after) / before × 100 only where denominator positive and runs comparable. Keep regression evidence and exclude differing setups from before/after claims.
5. From observability slice add PHI-safe OpenTelemetry HTTP/framework/DB spans and a local viewer if feasible. For release evidence record CI times, container size and build/deploy timings, restart/health/readiness, trace coverage, rollback, observed backup restore duration, agreed RPO/RTO and SLO/error budget coverage. Employer approval required for external disclosure.

Use [engineering impact ledger](engineering-impact-ledger.csv) and [career evidence template](../career/ENGINEERING_IMPACT.md). Every optimization requires hypothesis, before, change, after and correctness check. REG-01 and REG-02 are BASELINE_MEASURED. Further scenarios remain NOT_MEASURED until equivalent evidence exists.

## Slice 1 acceptance experiment

REG-03 rejected the wider facility/mobile/UHID candidate under the write p95 gate. REG-04 retained the compact non-unique mobile B-tree. Compare to the matched exact-mobile controls. The initial mixed-search baseline and original EXPLAIN remain separate. [Experiment and reproduction](../evidence/slice-1-acceptance/README.md)
