# Engineering journal

## 16 Nov 2026 · Mode 2 / Slice 1

- Owner authorized Slice 1 only. Mode 1 audit is the comparison reference. Exact v14 and v2 master remain in reference/.
- Docker CLI and Compose are installed, but Docker daemon access returned permission denied for this account. No PostgreSQL CLI/server was installed on PATH. Selected a workspace-only native PostgreSQL process via embedded-postgres for local development, integration and measurement. Compose remains available for operators with an authorized daemon.
- Use scoped synthetic staff sessions, generated per workspace, with server-side role lookup. No credentials are logged or committed. Supabase deployment and actual hospital authorities remain pending.
- PostgreSQL registration links patient, encounter, visit, Waiting token, command key and real actor audit in one transaction. Facility composite foreign keys guard relationships and the retry key prevents duplicate posting. Shared phone is a lookup hint.
- Next check: build the v14-compatible registration UI and run real PostgreSQL/API/browser verification. Benchmark only after the complete functional baseline works.

### Build, debugging and verification

- Built the registration desk, patient search, Waiting queue, print preview and unposted billing handoff with a v14-style shell. Compiled local styling and bundled icons/fonts. The preserved HTML hash is unchanged.
- The initial end-to-end attempts returned 500 on the locked roster query. The runtime role lacked the privilege required for a direct SELECT FOR SHARE. Replaced that query with a non-public SECURITY DEFINER function with a pinned search path that only validates and locks the scoped roster. Integration then passed under lifehis_app. Verified denial of runtime audit changes and cross-facility encounter inserts.
- Added strict validation for malformed calendar dates, control characters and unknown fields. After a client lost the successful registration response, the browser retained only its opaque key. Re-entry after reload returned the same patient/token, with one patient row in the database.
- npm test exit 0. 11 passed, including Fastify/DB tests and Chrome with five independent profiles. Concurrent same-key requests produced one create and eleven replays. An injected audit failure rolled back the whole command. See [test output](evidence/slice-1/tests.txt).
- Initial verified implementation checkpoint 0e57b8961cfbcc5e898cdd71cf103917da2f61f7. [Source manifest](evidence/slice-1/source-manifest.sha256).
- The initial native DB run established search and registration baselines. Repeated the complete test and benchmark protocol after verifying the launcher fix. Final measured source commit 709c69351bb6979ee3850956bdaddb6fb0b6650f. Search at 50 paced VUs had median p95 62.38 ms with two DB calls. Registration at 10 paced VUs had median p95 57.31 ms with 12 DB calls. All 960 write effects reconciled. Exact mobile used a sequential scan. These are baseline observations, with no optimization claim. [Measured evidence](evidence/slice-1/README.md).
- Plan checkpoint: Slice 2 awaits the owner. Retain existing results and capture date, capacity, role and charging policy before live scheduling. [Tracked v14 regressions](RISK_REGRESSION_TRACKER.md) and [owner exercise](learn/SLICE_1_OWNER_BRIEFING.md).

### Standalone launcher review

- Discovered a 57P01 idle-pool termination error during SIGTERM, even though normal startup and sign-in passed. Added sanitized idle-pool handling and put the embedded runtime in a supervised worker that drains the HTTP server and both pools before PostgreSQL. Used a dedicated IPC message to avoid the embedded wrapper’s global shutdown hook. Verified startup and staff auth across two restarts, and graceful SIGTERM and SIGINT exits. [Launcher evidence](evidence/slice-1/launcher.txt)
- Re-ran the five original high-risk repros as part of the v14 handler suite. The original defects remain tracked with exact target regression scenarios for later slices. [Rerun](evidence/slice-1/v14-regression-rerun.json)

## 16 Nov 2026 · Focused acceptance and index selection

- Audited the visible desktop controls, including conditional retry and modal paths. Fixed implicit print selection, stale doctor options, retry key loss on sign-out, stale staff context across tabs, dialog/focus persistence and misleading future-action copy. Chrome verified the reachable controls with synthetic staff and patients. [Control inventory](evidence/slice-1-acceptance/UI_INTERACTION_AUDIT.md)
- Split exact-mobile testing from the prior mixed search. Compared single-column, scoped and ordered candidate plans, then ran four fresh AB/BA pairs per timed strategy against the same seeded 100,003 rows. The wider ordered index sped search up but increased median registration p95 from 55.57 to 68.02 ms, above its 66.69 ms cap. It was rejected.
- The compact mobile B-tree lowered matched exact-mobile p95 from 1,065.59 to 14.57 ms. Registration p95 was 53.98 ms control and 47.80 ms treatment under the same short synthetic write protocol. Extra WAL was 2.14% and the index used 1.41 MiB. Both arms returned the same scoped result lists with zero observed errors. Retained a non-unique migration. [Results, EXPLAIN and raw data](evidence/slice-1-acceptance/README.md)
- Final npm test passed 12 checks. Also verified readiness, sign-in/out and shutdown on the existing local synthetic database after migration. Kept the original v14 HTML, mixed-search baseline and plans byte-for-byte. [Acceptance tests](evidence/slice-1-acceptance/tests.txt) · [Existing-database launcher check](evidence/slice-1-acceptance/launcher.txt)
- Next authorization remains Slice 2. The [owner walkthrough](learn/SLICE_1_ACCEPTANCE_WALKTHROUGH.md) covers the request, transaction, scoped search, retry and index trade-off.

## 16 Nov 2026 · Mode 2 / Slice 2

- Owner accepted Slice 1 and authorized appointment scheduling, arrival and token management. Ran the v14 handler probe before implementing. Two staged stale selections created two Booked records for the same consultant/date/start. That reproduces an application correctness failure, with no response-time comparison. [Raw probe](evidence/slice-2/handler-probes.json)
- Migration 003 adds dated roster and slots, appointments and event tables. Two partial uniqueness rules enforce live capacity and the source's patient/doctor/day rule within the synthetic scope. Scoped booking keys replay an existing appointment. A roster function locks only the scoped slot, doctor, department and effective dated row. Existing registration and mobile migrations remain immutable. [Migration and schema](data-model.md#slice-2-physical-implementation)
- The check-in and cancellation services lock the same row. Check-in writes one encounter, visit, Waiting token and event in one transaction, and uses the appointment ID to recover committed results. Operational token actions use a consultant/day transaction lock and matching revisions. Explicit Done replaces v14's implicit change to a different token.
- The first dated-read test exposed double-escaped date validation. Fixed the JSON Schema with ASCII digit classes. The first Chrome run exposed ambiguous accessible names around the native selects. Added explicit labels, and Chrome now covers filters, contention, recovery, retry, slips and permissions. A simulated load error exposed a lingering failure notice, cleared on explicit refresh. [UI audit](evidence/slice-2/UI_INTERACTION_AUDIT.md)
- Verified both the clean migration and upgrade from an isolated Slice 1 ledger with seeded prior tokens. Tested duplicate DB writes, concurrent independent check-ins, cancelled slot reuse, event failure rollback, branch and role denial, stale slot and queue revisions. Historical Slice 1 test commands remain intact with the two formerly future tab expectations updated. [Evidence](evidence/slice-2/README.md)
- Captured the first instrumented local API baseline after passing correctness. Initial harness debugging corrected an invalid fixture age-column name before recording final evidence. SQL plans and driver/HTTP timings are distinct. No read-performance tuning was applied to this baseline. [Benchmark](evidence/slice-2/README.md#performance-baseline)
- Next checkpoint is owner review of local Slice 2. Confirm calendar and operational rules and legacy authority before any real activation. Slice 3 requires separate authorization. [Owner briefing](learn/SLICE_2_OWNER_BRIEFING.md)

## 17 Nov 2026 · Administration-first

- Reviewed the exact Downloads copy of v14, verified its hash against the preserved reference, and recorded the ten cards, source behaviors and downstream mappings. [Source audit](ADMINISTRATION_SOURCE_AUDIT.md)
- Added transactional write attribution, UTC metadata, append-only snapshots, trusted HTTP-peer attribution and named SQL principal fallback. Existing medical and session data are minimized in snapshots. The migration keeps historical identity/IP unknown where unavailable. [Design](ADMINISTRATION_ARCHITECTURE.md)
- Implemented one master through the existing Administration route and staff permissions. Added nullable relational links for the future Department Master and current service catalog. The PostgreSQL dependency rule handles status changes and direct SQL. Existing OP and scheduling behavior use the same repositories and transactions.
- Initial focused Chrome run found an ambiguous Type label. The explicit accessible name fixed it. An overlapping regression run hit the checksum guard while the in-progress 004 file changed on disk. Final verification runs against the finished file on fresh databases. [Final verification](evidence/administration/README.md)
- Final suite passed 24 test results. Ran the history trigger comparison on a disposable cluster and captured the mixed paired results and query plans. Started the isolated Administration demo and verified readiness and an authorized list response. [Measurement and test artifacts](evidence/administration/README.md)

## Administration Slice 2 · Department Master · 2026-11-17

Preserved the v14 HTML and existing department identities and OP token prefixes. Reused the reference bridge, facility-scoped permissions, PostgreSQL metadata, and append-only history. Migration 005 adds managed fields, revision and constraints; it keeps the existing department-to-center FK. New Admin rows without an approved queue prefix do not appear in OP registration options. The repository reads the Staff count from real assignments and the UI marks unavailable Services counts Pending.

Initial Chrome run correctly lost the edited row when the search still contained the previous HOD. Updated the assertion to verify the row disappears and comes back under the new search. Engineering evidence captures the final test transcript, audit rollback, timing limitations, Chrome comparisons, and unresolved domain policy. See [Department Master evidence](evidence/department-master/README.md). No production migration or new master beyond Department.

## One-schema audit migration

The project team confirmed one application schema. Migration 006 moves the history tables and functions in place and keeps audit enforcement transactional. The 4176 profile was backed up and reconciled under lock. See [live evidence and test transcripts](evidence/one-schema/README.md) for counts, identity, rollback results and connection details.

## 18 Nov 2026 · v16 Audit Log presentation

- Reused the v16 search, counter, module badges and four-column table with plain-language descriptions from the scoped audit feed. Time uses the facility time zone. Search covers loaded history and preserves the query when older events are loaded. The API, migration files and PostgreSQL history are unchanged.
- A focused test exposed that the first hospital name save has no previous persisted name. The table now describes it as setting the name and displays an old and new value only when both are present.
- Compared the original and connected views in Chrome at 1649×929. Verified two real synthetic QA Imaging events on the LAN preview, loading older events, and the absence of horizontal table scrolling at 1649×929 and 1024×768. `npm test` exited 0 with 30 passed, zero failed and the opt-in master screenshot test skipped. The v16 prototype hash still matches the preserved original.
- Added color-coded action tags inside Event. Existing audit snapshots identify name and status changes. Other updates use a general tag. Chrome verified Created, Name changed, Deactivated and Updated against the running LAN preview. The focused v16 workflow test passed after `npm run build:web`.

## 20 Nov 2026 · Administration and OP closure

- Checkpointed the existing v16 preview edits in a separate worktree at `cc82719`. Used disposable synthetic PostgreSQL clusters for writes and a read-only catalog check for the 4177 preview. Original v14/v16 hashes were verified.
- Fixed OP retry keys on plain HTTP in Chrome, stale booking patient selection, patient/queue handoffs and authorized read-only OP presentation. Applied the configured facility display name to the connected OP header and token slip. Extended the scoped audit projection in migration 011 so the v16 Audit Log can describe more master edits using existing protected history.
- Final `npm test` passed 31 results with zero failures or skips. Verified concurrent booking and check-in, cross-facility access, rollback, registration persistence after Fastify restart, and representative v16 comparisons. The review app uses a separate profile on port 4178. Follow the [evidence and reviewer walkthrough](evidence/administration-op-closure/README.md) for reproduction, outstanding contracts and independent acceptance.

## Automatic audit history in migrations

- Added migration 010 and integrated default audit provisioning into the existing migration runner. New `his` business tables created by later migrations receive metadata and matching `z_` history before the next migration statement. Opening exemption declarations record the reviewer reference and reason and retain metadata stamping.
- The disposable integration test verified first-write capture, exemption enforcement, privilege denial and transaction rollback. Existing migrations and the owner LAN preview were not modified. [Design, examples and transcript](evidence/audit-defaults/README.md)

## 20 Nov 2026 · Controlled SaaS integration

- Integrated `58d6684`, `f41ff60` and `94180e9` in a dedicated review worktree. Kept both 010 and 011 SQL files and validated the exact synthetic closure-ledger reconciliation path. Separated the preview provisioner process from the Fastify runtime.
- Exercised both customers through the real Administration and OP browser workflows and replaced the pilot report route with verification of the actual token-slip PDF. Tested database identity, restricted grants, bounded pools, migration repeatability and customer-specific restore. [Evidence and reviewer access](evidence/saas-integration/README.md)
- Final `npm test` passed 42 results with zero failures or skips. Live checks on 4179 passed for both hospitals. Read-only checks confirmed that 4177 and 4178 retained their approved migration ledgers.

## 20 Nov 2026 · Company Super Admin onboarding

- Inspected the v16 Super Admin source and Chrome views. Reused the reference shell, tabs, controls and drawer styling for the supported client list, onboarding and Activity Log. Kept commercial and multi-site controls pending. Separated company and staff login.
- Added a durable company directory and worker-owned state transitions. Verified the interrupted provisioning and retry path, explicit activation, role and database isolation, the activated hospital's real Administration and OP flows, and persistence after restarting PostgreSQL and Fastify. [Evidence](evidence/company-onboarding/README.md)
- The full suite passed 48 results. The final focused rerun passed six results after adding activation validation for the initial staff identities and roles. The 4180 preview was restarted with the final worker. The earlier previews remained ready.

## 24 Nov 2026 · Final stabilization

- Created a final review worktree from `c8f177e` and brought over the five labeled test accounts. Verified the v14 and v16 hashes and confirmed the tenant and control migration SQL stayed byte-identical.
- Made company readiness check the directory, clarified separate company sign-in in hospital navigation, guarded the console against stale responses and extended the onboarding acceptance test through the OP queue and hospital Audit Log.
- Started the integrated synthetic preview on loopback port 4181. Verified its five logins and read both seeded hospital migration ledgers and audit catalogs. Previews 4177–4180 kept their processes and databases. Independent acceptance remains pending. [Reviewer handoff](evidence/final-stabilization/README.md) · [Engineering evidence](evidence/final-stabilization/ZOETICKET_LOG.md)
- Full Chrome, API and PostgreSQL regressions exited 0 with 49 passed, zero failed and zero skipped. Both v16 comparison options and the isolated customer restore ran. [Final transcript](evidence/final-stabilization/verification.txt)

## 25 Nov 2026 · Super Admin operator refinement

- Created an isolated review on 4182 from `b7fbc3a`. Reused the v16 shell, styling and drawer helpers. Replaced unavailable commercial metrics with directory counts and connected the hospital drawer to real validation outcomes and company activity.
- Added company-authorized safe customer details and stable-ID cursor paging for activity. The original activity array response remains available. Tenant and company SQL migrations and both reference files remain byte-identical.
- Chrome exposed an activity query parameter mismatch with Fastify's no-coercion configuration. Validated the decimal string at the boundary before converting it. Fixed the activity selector's accessible name and reused a valid session in the restart test to keep the regression within the existing login rate limit.
- Prepared a genuine worker-validated Orchid Hospital request on 4182, with staff access locked until the operator activates it. Verified targeted Chrome and company integration checks, stale-directory recovery, and secure staff handoff. [Review evidence](evidence/operator-refinement/README.md)
- Final verification passed 8 focused and 50 full-suite test results. The full run included Chrome parity and the isolated Hospital A restore rehearsal. Independent acceptance remains pending. [Transcript](evidence/operator-refinement/verification.txt)

## 25 Nov 2026 · Unified local demo

- Consolidated the owner demo on 4182 and stopped the older 4177 and 4181 preview processes. Kept the original worktrees, files, database folders and migration checksums.
- Enabled short aliases for the specified local synthetic identities. Credential checks, protected sessions and role boundaries remain in effect. Dashboard navigation and OP review links make the IT Admin path usable without granting reception actions.
- Filled empty sample queues and appointment lists through the reception API for Hospital A and Hospital B. Repointed the owner tools and limited the read-only terminal connection to Hospital A Administration data. [Demo walkthrough](evidence/unified-demo/README.md)
- Full regression passed 50 results with zero failures or skips. The live Chrome scope and read-only owner launcher checks passed. [Transcript](evidence/unified-demo/verification.txt)

## 2026-12-02 — Controlled prototype reconciliation and review data

Starting `52d3967`, retained incoming v18 Billing hierarchy restoration/migration 017. Added explicit finance-review-only synthetic seed through authenticated APIs, per-hospital markers and repeatability/preservation checks. Populated A/B with distinct masters, mapped administration groups/ledgers and reception activity. Reconciled dashboard department chart and operational composition against v18 with actual SQL-backed counts; unsupported IP/revenue/lab metrics remain unavailable. Updated stale migration-count and Billing parent browser assertions. Evidence, failures and final test transcript: `docs/evidence/prototype-reconciliation/README.md`. Owner acceptance pending; no production changes.

Final verification detail: full regression 56 passed / 1 stale chart-title selector failed / 3 skipped. Corrected selector; focused final browser + empty/populated dashboard suites 2 passed, 0 failed. Retained all raw runs including an interrupted run. Chrome captures and seed repeatability checks passed. Current review environment remains on 4183; independent acceptance pending.

## 2026-12-02 — Department store mapping UI preview

Owner clarified Store Master will arrive later and authorized a UI using v16 prototype store examples. Department forms now show a clearly labelled, local-only dropdown/time mapping editor with add/edit/remove and duplicate/incomplete input checks. Preview mappings do not persist; department save is blocked while mappings or mapping inputs are present, avoiding false success. Department type cards removed; omitted API type inserts NULL and preserves existing type on edit. Existing nullable database column supports this without schema migration; activation checks the service center, not an unavailable classification. This does not establish store ownership, time interval policy, or inventory routing. `npm run build` passed; `node --test --test-concurrency=1 tests/department.test.mjs tests/department-browser.test.mjs` passed 2/2. Browser review on port 4183 confirmed example options, absent cards, warning and incomplete-input handling. Store integration and mapping persistence are pending the real Store Master contract and reviewer decisions.

## 2026-12-02 — Services & Tariff Master

Connected Administration service CRUD to `his.services` with migration 018, revision checks, six fixed classifications, optional Service Group reference and protected audit history. Kept the existing service IDs and separation between service classification and accounting. Seeded 36/24 services into the two synthetic review hospitals with no duplicates on rerun. Chrome compared v18 and connected rows at desktop/laptop sizes and exercised composed filters. See [implementation and verification](evidence/services-tariff/README.md).
