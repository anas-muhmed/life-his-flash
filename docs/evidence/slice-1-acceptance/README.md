# Slice 1 acceptance and exact-mobile index experiment

[UI inventory and classifications](UI_INTERACTION_AUDIT.md) · [Owner walkthrough](../../learn/SLICE_1_ACCEPTANCE_WALKTHROUGH.md) · [Original Slice 1 baseline](../slice-1/README.md)

The original mixed-search run and plans are preserved as a separate historical baseline. The comparison below uses a fresh exact-mobile control. Its workload and queueing differ from the historical run.

## Setup

PostgreSQL 18.6, Node v24.22.1, Linux 7.0.0-43-generic, Intel(R) Core(TM) i5-6300U CPU @ 2.40GHz, 4 logical CPUs, 7.63 GiB RAM, loopback API and database on the same host. App pool 10, PostgreSQL max connections 40, shared buffers 128 MiB, fsync and synchronous commit on.

100,000 generated rows and three fixed fixtures per arm. Main Campus has 80,002 patients and Branch has 20,001. Exact lookups cover two ordinary three-match numbers, a shared family number, a miss, and a deliberately skewed phone with 204 Main Campus and 52 Branch matches. Each write uses a unique retry key. The write phase uses one shared synthetic contact to stress repeated index-key maintenance.

Each strategy used four matched AB/BA pairs, alternating order. Every arm uses a fresh disposable cluster with the same seed and a warm-up. Read clients were 50 paced staff sessions and write clients were 10. The period is 500 ms with a nominal 8-second window, after 3 seconds of warm-up per operation. Each read arm reconciles 800 measured lookups and each write arm 160 registrations. Client workers wait for the previous response before issuing their next request, so a saturated control drains beyond the nominal window. Throughput uses actual elapsed time. API timing includes response parsing.

The gates are a ≥25% exact-mobile API p95 reduction, substantially fewer shared buffers for the skewed case, unchanged results and no errors, ≤6 MiB added index size, ≤25% added WAL, and registration p95 no more than the control plus the greater of 3 ms or 20%. The ordered candidate must also avoid a separate hot-case sort. The compact candidate may sort the filtered candidates if it touches no more than 10% of control shared buffers.

## Plans and selectivity

| Screened index | Size MiB | Ordinary execution ms | Ordinary buffers | Skewed execution ms | Skewed buffers | Skewed plan |
|---|---:|---:|---:|---:|---:|---|
| none | 0.00 | 21.294 | 2035 | 39.462 | 2412 | Limit → Index Scan |
| mobile | 1.41 | 0.064 | 3 | 0.177 | 8 | Limit → Sort → Index Scan |
| facility-mobile | 2.19 | 0.075 | 4 | 35.329 | 2412 | Limit → Index Scan |
| facility-mobile-uhid | 4.77 | 0.060 | 4 | 0.057 | 4 | Limit → Index Scan |

The ordered candidate applies both equality predicates and emits UHID order through a single index scan. The compact candidate scans the matching mobile entries, applies the existing facility filter, and sorts the short list. A covering index would duplicate more patient data and was excluded from testing. PostgreSQL considers sort avoidance and the leading keys of multicolumn B-trees when planning these operations. [Multicolumn indexes](https://www.postgresql.org/docs/18/indexes-multicolumn.html) · [Indexes and ordering](https://www.postgresql.org/docs/18/indexes-ordering.html) · [Covering indexes](https://www.postgresql.org/docs/18/indexes-index-only-scans.html)

## Matched API and database results

Latency and throughput are medians of the four arm-level results. Error denominators count measured operations across all four arms. DB p95 covers PostgreSQL calls as observed by the API, including connection or queue delays where applicable. Per-query execution and buffer details are in the JSON.

| Strategy | Arm | Workload | API p50 ms | API p95 ms | API p99 ms | Req/s | Error rate | DB p95 ms |
|---|---|---|---:|---:|---:|---:|---:|---:|
| ordered | control | read | 822.94 | 1116.38 | 1205.93 | 57.12 | 0% (0/3,200) | 1094.09 |
| ordered | control | write | 20.12 | 55.57 | 77.75 | 20.06 | 0% (0/640) | 48.45 |
| ordered | treatment | read | 5.83 | 21.53 | 35.48 | 100.05 | 0% (0/3,200) | 12.62 |
| ordered | treatment | write | 21.25 | 68.02 | 81.83 | 20.07 | 0% (0/640) | 59.79 |
| compact | control | read | 810.11 | 1065.59 | 1176.68 | 58.88 | 0% (0/3,200) | 1054.36 |
| compact | control | write | 22.35 | 53.98 | 75.16 | 19.98 | 0% (0/640) | 47.66 |
| compact | treatment | read | 4.97 | 14.57 | 28.34 | 100.08 | 0% (0/3,200) | 8.58 |
| compact | treatment | write | 22.03 | 47.80 | 66.88 | 20.04 | 0% (0/640) | 42.23 |

| Candidate | Mobile p95 reduction | Registration p95 change | Allowed registration p95 | Extra WAL/write | Size | Decision |
|---|---:|---:|---:|---:|---:|---|
| ordered | 98.07% | +22.40% | 66.69 ms | +4.04% | 4.77 MiB | Rejected by gate |
| compact | 98.63% | -11.45% | 64.78 ms | +2.14% | 1.41 MiB | Retained |

WAL is the WAL stream byte delta per measured write on each disposable cluster. The raw file keeps queries/request, per-run percentiles and aggregate PostgreSQL table/index I/O counters. These counters include fixture and warm-up activity. Both arms used two DB calls per search and twelve per registration. The replay, scope and one-row-per-registration reconciliations agreed. Individual results varied on the shared host. These measurements establish a synthetic local trade-off and do not imply a hospital SLA or production readiness.

Retained the non-unique mobile B-tree in migration 002. The facility predicate remains mandatory. Very high shared-number cardinality or a different physical distribution may favor the ordered design, so revisit the index only with representative measurements. A hosted rollout and lock-management plan need separate validation.

The ordered pilot also showed a large read gain and a +40.28% registration p95 change. It is preserved rather than pooled with the final ordered run. The browser staff-context assertion was added before the final comparisons. The pilot and final ordered screening timers include plan collection in the build field, so those fields are excluded from maintenance claims.

- [Ordered pilot raw results](ordered-pilot.json)
- [Matched ordered raw results](ordered.json)
- [Matched compact raw results](compact.json)
- [Chrome and regression outputs](tests.txt)

## Reproduce

From the package root using Node 24, supported local Chrome and disposable synthetic PostgreSQL. pdftotext is optional for confirming the print document’s extracted text.

~~~sh
npm ci
HIS_BROWSER_EVIDENCE="$PWD/../work/slice1-acceptance-chrome" npm test
HIS_MOBILE_PAIRS=4 HIS_MOBILE_STRATEGY=ordered HIS_BENCH_OUT="$PWD/../work/slice1-mobile-ordered" node bench/mobile-index.mjs
HIS_MOBILE_PAIRS=4 HIS_MOBILE_STRATEGY=compact HIS_BENCH_OUT="$PWD/../work/slice1-mobile-compact" node bench/mobile-index.mjs
~~~

For exact historical harness/source revisions, each raw file includes its Git commit. The experiment drops candidate indexes only in its disposable clusters. It leaves any running local demo database untouched. [Reading EXPLAIN](https://www.postgresql.org/docs/18/using-explain.html)
