# Slice 1 verification and local baseline

[OBSERVED] Source snapshot 709c69351bb6979ee3850956bdaddb6fb0b6650f. The [SHA-256 manifest](source-manifest.sha256) identifies the measured implementation and harness. Test and benchmark clusters were disposable, isolated and synthetic. Docker daemon permission was unavailable. Native PostgreSQL 18.6, Node 24.22.1 and Chrome 156.0.8078.47 ran locally.

## Functional evidence

| Check | [OBSERVED] result |
|---|---|
| npm test | 11 Node test results passed, zero failed or skipped. Includes TypeScript and Vite production builds, PostgreSQL integration, and one Playwright journey across five isolated staff profiles. [Test output](tests.txt) |
| Two authorized sessions | A Main Campus registration reached PostgreSQL. Reload found the same UHID and the second Main Campus receptionist saw it by mobile and in the token queue. Independently authenticated Branch and Queue Observer profiles saw only permitted records. |
| Concurrent registration | 12 overlapping submissions with the same key yielded one 201 and eleven 200 responses with the same IDs. Ten separate registrations sharing a phone had ten distinct UHIDs and tokens. |
| Rollback and replay | The test forced audit insert failure and verified no patient, encounter, visit, token, audit or command row remained. Reusing the key later worked. In Chrome the first response was dropped after 201, the form was re-entered after reload, and the replay returned the original IDs with one patient row. |
| Authorization and database safeguards | Anonymous and wrong-role requests deny. Branch record access returns no match/404. Origin mismatch and roster mismatch deny. Revocation and changed grants are enforced. Direct cross-facility FK writes and audit UPDATE/DELETE fail for the runtime user. |
| Standalone launcher | Local readiness and staff sign-in/sign-out passed on two starts. SIGTERM and SIGINT drained clients and stopped PostgreSQL with exit 0. [Launcher output](launcher.txt) |
| Original risks | The six focused v14 probes passed again on the unchanged reference, reproducing the original gaps. [Rerun](v14-regression-rerun.json) · [Remediation tracker](../../RISK_REGRESSION_TRACKER.md) |
| Visual comparison | The 1440×1000 Chrome smoke retained the sidebar, section chips and two-pane registration form. No uncaught page errors or external requests occurred. [v14 reference](../v14-op.png) · [Registration](registration.png) · [Confirmed](registered.png) · [Queue](token-queue.png) |

## Measured PostgreSQL and API baseline

100,000 generated patients plus three fixed fixtures. At workload start, 80,002 rows were in Main Campus and 20,001 in Branch. All HTTP traffic and PostgreSQL stayed on the same i5-6300U Linux host (4 logical CPUs, 7.63 GiB physical RAM). Database max connections 40, application pool 10, shared buffers 128 MiB, fsync and synchronous_commit enabled. One signed-in synthetic session per virtual user was provisioned before warm-up. Search mixed exact UHID, normalized mobile, broad and narrow name prefixes. Registrations used distinct commands, server-generated IDs and one shared fictitious contact. Error results include absent matches or incorrect response shape.

Three 12-second measured repetitions per row, each after a 4-second warm-up. Fixed request period 500 ms per VU. Percentiles are medians of run-level percentiles. Throughput divides by the harness-observed elapsed time. The 50-VU workload is paced. The same local process and warmed database were reused across repetitions, and the write phase accumulated synthetic records. HTTP timings include fetch and body read. The higher concurrency runs occurred later, and the latency ordering is non-monotonic. These runs establish a short same-host baseline; they do not establish a scaling law, regional SLA or optimization result.

| Scenario | VUs | Measured requests | p50 ms | p95 ms | p99 ms | req/s | DB calls/request | Errors |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Patient search | 1 | 72 | 19.93 | 93.98 | 129.35 | 2.09 | 2 | 0 |
| Patient search | 10 | 720 | 10.81 | 81.69 | 110.14 | 20.06 | 2 | 0 |
| Patient search | 50 | 3,600 | 6.49 | 62.38 | 105.05 | 100.06 | 2 | 0 |
| Registration | 10 | 720 | 21.11 | 57.31 | 66.08 | 20.05 | 12 | 0 |

All 960 warm-up plus measured registrations reconciled to the same number of encounters, visits, tokens, audit events and completed commands. The largest observed SQL round trip in search at 50 VUs was 229.36 ms. For registration it was 61.19 ms. The search response used 499 B median and 1,274 B p95 in the first 50-VU repetition. The registration response used 462 B median in the first write repetition. The JS bundle was 39,857 B raw and 13,831 B gzip. CSS was 25,121 B raw and 5,442 B gzip. Gzip sizes are offline compression of built assets.

The sampled peak for search at 50 VUs was 317.25 MiB RSS in the combined Node API/harness process and 647.98 MiB summed PostgreSQL RSS. Per-run CPU means peaked at 29.81% and 101.40% of one CPU respectively. The Postgres RSS sum can count shared pages repeatedly. At most 10 app connections and 3 active app queries appeared in one-second samples. A short wait between samples could be missed. The database, API and load driver shared a host. Structured log I/O was off and timing instrumentation on. No cold or remote latency run.

At 100,000 generated patients, the warm plan for exact UHID used the unique index and executed in **0.042 ms**. Exact mobile used a sequential scan over the table and executed in **21.203 ms**. Name prefixes used the UHID-order index and filtered 312 and 964 rows in the sampled queries. These are single EXPLAIN captures at each scale. A scoped mobile index is a candidate for a separate controlled experiment. No indexing optimization was made in this slice.

For the separate small-fixture Chrome run, median submit-to-confirmation was **111.47 ms** and median search-fill-to-visible was **376.96 ms**, including the debounce and harness waits. Resource Timing recorded 185,654 B of static asset transfers in the first fresh context.

[Raw workload/environment/resource samples](baseline.json) · [Server query plans](query-plans.json) · [Benchmark command output](benchmark-run.txt) · [Browser timing samples](browser-timings.json)

## Reproduce

From the package root with Node 24 and local Chrome:

~~~sh
npm ci
HIS_BROWSER_EVIDENCE="$PWD/../work/lifehis-slice1/browser" npm test
node docs/evidence/slice-1/verify-launcher.mjs
HIS_BENCH_OUT="$PWD/../work/lifehis-slice1/benchmark" npm run benchmark
HIS_BROWSER_EVIDENCE="$PWD/../work/lifehis-slice1/browser" node docs/evidence/slice-1/measure-browser.mjs
sha256sum -c docs/evidence/slice-1/source-manifest.sha256
~~~

Stop the persistent local demo before running the launcher verification, which uses the same workspace database. The optional HIS_BASELINE_COMMIT records the source commit. Benchmark knobs are documented in the script, with defaults matching these runs. Browser timings use small fixtures under loopback and include Playwright waiting and the search debounce. The [owner briefing](../../learn/SLICE_1_OWNER_BRIEFING.md) explains how to exercise the same commands manually.
