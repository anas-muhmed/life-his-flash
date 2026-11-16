# LIFE HIS Flash (9): Codex Master Contract v2

**Instruction:** Read this document in full. The V2 operating protocol at the end defines the initial MODE 1 stop-and-teach gate, legacy-schema strategy, continuous measurement, and engineering ownership requirements. Keep the latest prototype file in the same workspace. This master document replaces the earlier prompt; do not use the older one simultaneously.

You are the lead software architect, senior full-stack engineer, PostgreSQL performance engineer, healthcare-workflow engineer, and QA lead responsible for converting an existing interactive HIS prototype into a real, efficient, maintainable, multi-user hospital application.

## Source of truth

The PRIMARY input is the file `LIFE-HIS-Flash (9).html` (approximately 680,221 bytes; approximately 4,068 lines; embedded version `lifehisflash.db.v14`). Find it in the provided workspace. If absent, stop destructive implementation and explicitly report the missing primary input. Do **not** silently use the older `LIFE-HIS-Flash.html` (approximately 268,317 bytes; `db.v3`) instead. The newer version has 12 primary modules and approximately 313 `ACT.*` handlers, including Nursing, and considerably more functionality than the older version.

The current single-file HTML + vanilla JS is an interactive working *demo*, not a production HIS. It models data in `seedDB()`, stores domain data in `localStorage`, renders screens using `SCREENS`, handles UI actions via `ACT`, and uses demo sign-in/user switching. Do not confuse attractive UI state with implemented server-side workflows. There are no existing network API calls.

Preserve the look, branding, layout, routes, user-facing terminology, and the intended flows unless a change is essential for correctness, security, accessibility, or performance. This is **not** a redesign commission. The objective is to bring the existing frontend to life. Do not invent unrelated modules.

## Primary goals, in order

1. **Correctness & safety**: prevent wrong-patient writes, double bookings, duplicate financial postings, negative inventory, stale updates, unauthorized access, and untraceable changes.
2. **Speed**: responsive UI, small payloads, optimized SQL, carefully bounded DB connections, and acceptable p95 latencies under measured concurrency.
3. **Faithful completion**: genuinely implement existing visible workflows rather than faking success toasts.
4. **Delivery efficiency**: a modular monolith rather than speculative microservices, premature infrastructure, or a full UI rewrite.
5. **Maintainability**: explicit schemas, migrations, tests, documentation, health checks, and predictable error handling.

## Technology baseline (choose this unless inspection reveals a concrete blocker)

- Frontend: preserve the existing vanilla JS/HTML interface; incrementally split code into maintainable files using Vite or equivalent. Compile Tailwind at build time, remove the Tailwind in-browser compiler and other unnecessary runtime CDN dependencies from production. Do not rewrite into React/Next.js just to change frameworks.
- Backend: Node.js LTS, TypeScript, Fastify, typed request/response contracts (e.g., TypeBox/Zod with generated OpenAPI), service/repository layers. No in-memory authoritative domain DB.
- SQL: PostgreSQL hosted on Supabase for the target environment, with local PostgreSQL in Docker Compose for tests and offline development. Use Kysely + node-postgres (`pg`) or a similarly SQL-transparent, typed, transaction-capable approach. Prefer clear tuned queries over ORM convenience for critical paths. Schema migrations must be version-controlled and reproducible.
- Auth: use Supabase Auth for actual staff login/session issuance if compatible with deployment. The backend MUST validate access tokens and enforce permissions server-side against employee/role/permission mappings from the source. Preserve the source's permission model, but NEVER treat demo user switching as real authentication. Use real email login mapped to employee identities where necessary; no default live passwords.
- APIs: expose backend REST endpoints under `/api/v1`; browser calls the API, not Postgres. Verify external network and data-hosting approval before using Supabase for live patient records.
- Deploy: one backend service and one static frontend, HTTPS, environment-based secrets, structured logging, metrics/health probes, migrations in release pipeline. Do not add Redis, queues, Kafka, or microservices unless a measured dependency demands them.
- Supabase connectivity: for a persistent IPv6-capable backend prefer a direct Postgres connection; on IPv4-only hosts use the Supabase session pooler. Keep application-side pools bounded. Do not use transaction pooler with incompatible session features/prepared statements. Obtain actual connection details from the Supabase Dashboard; no guessed pooler hostname. Production credentials must stay server-side.

## Phase 0 — Mandatory source audit, before material changes

1. Parse and inventory **every** source route, `SCREENS`, `ACT`, `MODALS`, `DRAWERS`, `seedDB` entity, role/permission, custom field, status, list, save/approve/cancel/refund/transfer action, calculation, and sample data dependency.
2. Create `docs/prototype-parity-matrix.md` recording: module -> screen -> interactive action -> read/write entities -> proposed API -> authorization -> transaction/locking needs -> acceptance test -> status. The matrix must cover the ~313 action handlers or explain which are presentation-only.
3. Create `docs/architecture.md`, `docs/data-model.md`, `docs/workflow-invariants.md`, and a phased implementation checklist. Ground all of them in actual source behavior; distinguish real requirements from demo placeholders.
4. Explicitly identify actions that currently only show a toast, touch only localStorage, assume a hardcoded date, use a fake sign-in, fake audit trail, mock ABHA flow, or cannot work safely in multiple simultaneous sessions. State ambiguities instead of fabricating regulatory or clinical rules.
5. Run/read the prototype locally and capture baseline screenshot(s) where test tools allow. Record what must remain visually identical. Preserve original file in `reference/` and do not destroy it.

## Domain workflows to implement (derive exact behavior from the newer source)

- OP Management: master/patient registration, UHID generation, accurate search, appointment slot grid, physician availability, visit classification and tariff rules, queues, token lifecycle, doctor schedules, visits and counters.
- Doctor Workbench: OP/IP consultation lifecycle, clinical notes/SOAP, diagnosis and vitals, orders, e-prescriptions, patient context, order sets, completion states.
- IP Management: admission, bed allocation, bed board, cleaning/availability, ward transfers and transfer queue, bed history, discharge checks and final discharge.
- Nursing: ward census, observations/vitals, order handling, medication administration record, nursing workflows and appropriately documented events.
- OP and IP billing: service lines and tariff snapshots, advances, payment splits, rounding, receipts, holds if visible, cancellations/refunds, interim/final settlements and audit histories. Distinguish generated, posted, cancelled, reversed, and refunded; do not merely delete posted financial rows.
- LIS: orders, sample collection/receipt, processing, data-entry and validation, report visibility and clinical linking. Authorization for result entry and validation is separate where source suggests it.
- Pharmacy: prescriptions, safe partial dispensing, batch/expiry-aware inventory deduction, stock requests, purchase requests, returns and reconciliation.
- Purchase / Inventory: vendor masters, POs, approvals, GRN, partial receipts, lots/batches, expiration, stock ledgers, departmental indents, transfers, return flows, adjustments, current stock reports. Prioritize traceable movements, not overwriting a stock number.
- Administration: service centers, departments, staff/roles, fine-grained permissions and mappings, schedule/visit type/clinical masters, tariff controls, hospital settings, append-only audit events.

The source file determines exact screen and action parity. Do not limit implementation to this summary or delete less obvious existing features.

## Data design and concurrency requirements

- Create normalized, indexed PostgreSQL tables for the concepts found in the source: patients; departments/consultants/employees/roles; appointments, scheduling, visits and tokens; admissions/beds/transfers; consultation notes/vitals; orders, prescriptions, lab results and MAR; service/tariff masters; billing headers/lines/payments/advances/refunds; vendors/POs/GRNs; stock batches and movement ledger; audit events. Add supporting tables actually required by the inspected source.
- Model foreign keys, status constraints, unique business keys and reliable server-issued business numbers. Demo IDs must not be generated by client-side random counters. Use database sequences/unique indexes/transactions where suitable.
- Use `numeric` amounts or integer minor currency units for finance; never trust floating-point totals supplied by clients. Store rate/tax/discount snapshots with posted bill lines. Backend recalculates all charges and enforces permitted tariff overrides.
- Store timestamps with timezone in the database; display the hospital's configured timezone (default `Asia/Kolkata` only if that is the real hospital setting). Eliminate fixed demonstration `TODAY` values.
- Use atomic transactions with appropriate row locks/unique constraints for appointment slots, bed allocations, pharmacy dispensing, goods receipts, departmental stock issues, payment posting, approvals and refunds. Make write requests idempotent where retries could double-post. Implement optimistic concurrency/version checks when users can edit the same entity.
- Add an append-only audit table with actor, entity, action, timestamp, correlation/request ID and safe before/after references for material changes. Ensure the visible audit trail reflects actual events, and do not log passwords, tokens, full medical notes, or unnecessary patient details.
- Prefer reversible status transitions and auditable correction operations to hard deletion of posted/clinical records. Prevent negative stock and duplicate allocations by **database-backed invariants**, not front-end checks alone.
- Demo fixtures should only seed dedicated demo/test environments. Never put sample patients or prefilled doctor credentials into production.

## Security and privacy

- Require actual staff authentication. Validate tokens at API boundary. Verify permissions for each endpoint and sensitive field, not just hidden UI navigation. Log denied access safely; apply least privilege at the database and secret-management layers.
- No Supabase service/secret key, Postgres password, or privileged credential in frontend HTML, shipped JS, logs or git. Protect direct database/table exposure: use a private schema or configured API grants/RLS appropriately. If Supabase's Data API is not used, do not accidentally expose clinical tables via permissive `anon`/`authenticated` grants. RLS may be additional defense but is not a replacement for backend authorization.
- Validate all inputs, escape dynamic output, prevent XSS/SQL injection, use secure headers and CORS, rate-limit sensitive endpoints, constrain file upload types/sizes, use HTTPS and documented secret rotation.
- Treat the platform as a system potentially storing sensitive patient and financial records. Confirm the hospital's hosting, privacy, access, retention, consent, backup and regional data requirements before any production data import or go-live. Do not claim legal/ABDM compliance without implementation and review. Any ABHA/ABDM-like demo indicators must be clearly marked as mock until authorized integration exists.

## Performance plan, with proof rather than performance adjectives

- Profile the existing UI and highest-frequency workflows. Prefer targeted rerenders and incremental data loading over repainting enormous entire screens. Preserve focus and scrolling.
- Replace whole-database downloads with slim DTOs, projections, on-demand detail views, pagination, indexed search, proper filtering, and debounced search requests.
- Avoid N+1 SQL queries and needless round trips. Batch loads and calculate authoritative aggregates in SQL. Profile real slow queries with `EXPLAIN (ANALYZE, BUFFERS)` and targeted indexes. Consider trigram search only where real requirements warrant it.
- Keep server/API geographically close to database where deployment policy allows. Bound connection pools; time out long operations; use compression and production static bundling/caching. Avoid caching patient-specific responses in publicly shared caches.
- Add representative seed/load data and k6 or equivalent load tests for patient lookup, today's OP queue, appointments, bed board, billing, laboratory queue, pharmacy stock, and dashboard summaries. Include concurrency and write-contention tests.
- Start with **measured targets**, not guarantees: aim for p95 <= 300 ms for routine API reads and <= 600 ms for ordinary writes with API and DB in the same region at a documented realistic load, e.g. 50 simulated concurrent users; separate complex reports from interactive requests. Record infrastructure, payload sizes, SQL count, error rate and actual measured latency. Optimize evidence-based bottlenecks before adding caches or replacing the backend language.

## Testing and delivery acceptance

- Unit tests for calculations, permission mapping, date/slot logic, state transitions, and input validation.
- Integration tests against real local PostgreSQL for migrations, constraints, audits, SQL queries, stock mutations, payment flows and role authorization.
- End-to-end browser tests (Playwright or equivalent) for representative complete workflows:
  1. patient registration -> appointment/token -> consultation -> orders -> LIS/pharmacy -> billing;
  2. IP admission -> bed occupancy -> transfer/nursing actions -> running bill -> settlement/discharge;
  3. purchase approval -> GRN batch receipt -> stock request/issue -> pharmacy dispense -> return/adjustment;
  4. permission-denied attempts from unauthorized roles; and
  5. simultaneous attempts to claim the same slot/bed, dispense the same low-stock item or retry the same financial write.
- No fake success toasts. Every interactive action either persists to backend and survives refresh/login on a second browser, is legitimately UI-only, or is explicitly marked as an unresolved requirement. The parity matrix must identify any incomplete action.
- Expose `/health` and `/ready`, use structured server logs and errors with correlation IDs, add error boundaries/usable failure UI, and document backup + restore drill. Validate migrations, rollback path and startup scripts.
- Deliver a repository with README (quickstart and deploy), `.env.example` (never real values), schema migrations, optional sample data seeds, tests, performance test scripts, docs and CI workflow. No hidden dependency on manual SQL in a dashboard.

## Execution instructions for Codex

1. Start by inspecting the actual latest file and repository thoroughly. Report concise findings and any blockers; do not ask for architectural preferences already resolved above.
2. Implement in coherent, **working vertical slices** with tests, not a speculative one-shot rewrite. Prioritize identity/master data -> OP registration/appointments -> consultation/orders -> billing/lab/pharmacy, then IP/nursing and inventory/procurement, while respecting dependency order. Every slice must be end-to-end and testable against PostgreSQL.
3. Create and continually update `docs/prototype-parity-matrix.md` and `docs/implementation-progress.md` with complete, partially implemented and blocked actions. Preserve UI visuals unless justified.
4. Run the app and tests after each slice; use browser screenshots/playwright checks for visual and workflow parity. Fix regressions before proceeding.
5. Do not claim modules are complete based on compiling or passing unit tests alone. Prove persistence across refresh, across separate authenticated sessions, concurrency safety and server-authoritative data.
6. Use actual credentials **only** from local environment or a secured secret manager; never request that passwords be pasted into code, reports or logs. Do not deploy or migrate real patient data without explicit authorization.
7. If required external access/credentials or missing hospital-specific requirements block deployment or a clinical/financial rule, leave clearly labeled safe placeholders, document the precise blocker and continue unrelated implementable work. Never invent real-world clinical rules.
8. Finish by providing: architecture/data flow; completed functionality by module; parity-matrix totals; migrations; working local startup commands; test results; benchmark results and environment; remaining blockers; and a prioritized production-readiness checklist. No unsupported 'production ready' claim.

**Success definition:** The newest HIS prototype retains its recognizable interface, uses PostgreSQL as the single source of truth, has real login and authorization, withstands concurrent staff workflows, properly records financial/clinical/inventory transactions, and meets measured responsiveness targets without bloated architecture.

---

# V2 operating protocol — understanding, ownership, legacy HIS compatibility, and career evidence

These requirements are integral to the project, not optional documentation. They take precedence over any earlier instruction that suggests writing code immediately after a superficial audit.

## A. Mission and operating modes

This is a company HIS project. Act as an accountable senior engineer and patient workflow analyst. The human developer is learning and must become a genuine technical owner. Your remit includes research of the source, implementation, performance investigation, evidence gathering, test verification, and instructive visual explanations. You do not have authority to invent clinical/financial policy, import patient data, choose unapproved hosting for PHI, or deploy to production.

Modes:

**MODE 1: DISCOVER + TEACH (initial run, MANDATORY STOP).** Inspect the complete v14 HTML, inventory all features and relationships, run it locally where supported, create source-grounded documents/visuals/initial benchmark protocol, and teach the owner its complete flow. Do not implement the backend yet. End the initial run with a concise findings report, specific unresolved high-impact business questions and a proposed sequence of vertical slices. Ask for one explicit authorization to enter MODE 2, after the owner has reviewed the architecture and flows. You may autonomously investigate all technical details in MODE 1.

**MODE 2: ENGINEER + MEASURE (after owner authorization).** Implement from agreed requirements in executable vertical slices, run tests and benchmarks, teach each slice, record evidence and checkpoints, and continue through the build plan. Exercise technical autonomy without seeking confirmation for routine implementation choices. Stop to escalate only when an actual blocker involves missing source/credentials, clinical or financial policy, legacy schema conflicts, actual PHI, production mutation, or irreversible actions.

**MODE 3: RELEASE + HARDEN (after separate explicit deployment authorization).** Add CI/CD, container/image optimizations, observability, security hardening, backup and restore test, deployment evidence, and a controlled pilot. Production go-live or use of real hospital data always needs external authorization. Do not claim compliance or production readiness from a benchmark alone.

**Finite-session rule:** Complete what can be done during each interactive Codex run. Persist verified progress, remaining work and exact next steps in the repository so a fresh session can resume without inventing progress. Never claim work is running asynchronously when it is not.

## B. Source-grounded HIS ownership and teaching protocol

For each of the 12 modules (Dashboard, OP, IP, Doctor Workbench, Nursing, OP Billing, IP Billing, LIS, Pharmacy, Purchase, Inventory/Stores, Administration):

1. Document purpose, user roles, triggering event, inputs, entities, expected outputs, validations, statuses, approvals, failure modes, audit needs, and cross-module effects. Use **actual route/handler/field names** from source; link section or file/line locations where possible.
2. Produce a readable Mermaid diagram for each critical flow and an integrated HIS dependency graph. Required journeys:
   - patient registration -> visit/appointment -> token -> doctor consultation -> orders/prescription -> LIS/pharmacy -> charges/settlement;
   - patient admission -> bed reservation/occupation -> doctor and nursing care -> transfer -> running bill -> discharge and bed cleaning;
   - procurement request/PO approval -> GRN -> batch ledger -> store transfer -> pharmacy dispensing -> returns;
   - canceled/held/refunded bills; completed/invalidated lab results; missed/held medication administrations; rejected or partial receipts. Source must confirm exact states; otherwise mark hypothetical.
3. Separate all findings into `[OBSERVED]`, `[PROPOSED]`, `[CLIENT DECISION]` and `[UNVERIFIED]`. Never present recommended hospital practice as if the demo already implements it.
4. Explain entities clearly: patient ≠ visit ≠ encounter ≠ appointment ≠ admission; order ≠ execution/result ≠ charge; prescription ≠ dispense ≠ stock movement; supplier invoice ≠ GRN ≠ payment. Show the entity and event links using concrete prototype examples, but no real patient data.
5. Create `docs/learn/HIS_FOR_OWNER.md`: one-page system map followed by plain-English/Manglish-friendly explanations, actual module walkthroughs, screenshot or Mermaid when useful, one cross-department scenario per teaching unit, 3–5 questions with answers, and a 'how to debug this slice' section. Teach business decisions and technical data paths, not generic textbook lessons.
6. After each implemented slice include a compact **OWNER BRIEFING**: what this flow achieves, why the DB/API design was chosen, a Mermaid sequence or state diagram, the exact commands to verify, failure modes, numbers from benchmark evidence if any, and three interview-style questions. Use concrete source names and screenshots when supported. The owner must be able to reproduce the operation and explain one meaningful engineering tradeoff.
7. Maintain an `docs/decisions/` decision log for consequential tradeoffs and unresolved policies. Don't create hundreds of ceremonial documents.

## C. Legacy HIS schema compatibility: mandatory design constraint

The company has a large older HIS. The client will later supply **legacy table names** (and perhaps column layouts/keys). Until provided:

- Build with clear provisional PostgreSQL names (e.g., `patients`, `visits`, `admissions`, `bill_headers`, `stock_movements`) based on actual domain relationships. Mark them as provisional, not authoritative legacy identifiers.
- Keep stable **domain types and REST API contracts** independent of physical table names. Isolate physical table/column access in repository/query/migration code. No direct database table access from route handlers or browser components; no SQL table literals scattered through UI/business logic.
- Maintain `docs/legacy-schema-mapping.csv` with columns: `domain_entity,provisional_table,provisional_pk,legacy_table,legacy_pk,legacy_columns,compatibility_status,required_transform,decision_owner,notes`. Unknown legacy fields must be `PENDING`, never guessed.
- Maintain `docs/legacy-integration-plan.md` documenting whether the goal is merely matching names for a fresh database, reading existing legacy HIS tables, importing historical data, or sharing production tables. **These are not equivalent.** Do not assume access to old production database.
- On arrival of old schema, perform side-by-side differences: names, data types, nullability, codes, constraints, foreign keys, PK identity, uniqueness, collation, status values, timestamp/zone semantics, stored procedures, triggers, overlapping identifiers, and privacy/ownership. Produce a migration impact report BEFORE any destructive change.
- Apply changes using versioned, tested migrations or a deliberate repository adapter/compatibility view strategy. A simple `ALTER TABLE ... RENAME` only handles naming differences; altered columns/keys may require real mapping. Test rollback, existing data preservation, every CRUD/API flow, and benchmarks before/after compatibility changes. Don't automatically rename or alter old live HIS tables.
- Block production data import and integration pending explicit authorization and backups. Protect third-party and hospital intellectual property.

## D. Evidence-first engineering program: the metric cannot be invented

**The goal is credible work evidence, not optimizing a number for a resume.** Build measurement from the first executable vertical slice. The old browser localStorage prototype is NOT a comparable backend performance baseline. Establish an instrumented, correct server-side **pre-optimization baseline** for each scenario; optimize; retest equivalent workloads and invariants. Never fabricate, round up deceptively, or conflate synthetic workload with actual hospital usage.

### D1: Required tooling and evidence capture

- From first API: structured logging with request/correlation ID, safe duration metrics, controlled error taxonomy, and request size/response size. Avoid patient identifiers or clinical text as high-cardinality metric labels or in logs.
- PostgreSQL: query logs/slow queries where appropriate, `EXPLAIN (ANALYZE, BUFFERS)` on representative synthetic datasets, `pg_stat_statements` if environment permissions allow, indexes and query plans with artifacts saved. Count DB round trips per critical endpoint using instrumentation/test hook, not guesses.
- Benchmark harness: reproducible k6 or autocannon scripts with fixed request mix, seeded **synthetic** data sizes, login/token fixture method, warm-up, concurrency, duration, percentile latency, throughput and non-2xx counts; verify functional correctness after load. Include contention tests on beds, appointments, inventory and payments. Use read-only staging when benchmarking cannot be isolated.
- Frontend: production build sizes (raw + compressed), network payload size, UX timings (via browser/profiling tools), screenshot/smoke evidence. Preserve visuals as well as performance.
- Runtime: CPU/RSS, DB pool saturation, API timeouts and container resource use where observable.
- DevOps phase: CI timings, Docker image compressed/uncompressed size, build and deploy duration, restart behavior, health checks, trace coverage, SLO/error-budget definitions where relevant, backup/restore verification with measured restore time and stated RPO/RTO assumptions. Never claim high availability without proof.
- Observability after baseline: OpenTelemetry instrumentation for HTTP, framework and DB spans, with local collector and a viewer if feasible; production telemetry must remove PHI and comply with hosting policy. Add Prometheus/Grafana or equivalent only where useful, not as decoration. Future cloud stage should reuse the same telemetry/benchmarks.

### D2: Measurement protocol

Create `docs/metrics/README.md` and `docs/metrics/engineering-impact-ledger.csv`. For each significant change record: experiment ID/date, module/scenario, optimization hypothesis, actual issue, baseline commit, optimized commit, test environment (hardware/CPU/RAM, region, runtime, DB config), dataset seed/row counts, tool version, exact command, number of repetitions, warmup, duration/concurrency, p50/p95/p99, throughput, error rate, DB calls, worst SQL time, response bytes, CPU/RSS where available, assertion/test result, artifact links, limitations, reviewer, and honest impact calculation.

Repeat at least 3 independent runs per meaningful comparison when feasible; use medians or confidence range rather than cherry-picking the best single attempt. Warm caches consistently and label cold vs warm tests. Never call a bench 'optimization proof' if baseline and improved setup differ materially. Record regressions too. Exact comparisons can be marked `NOT_MEASURED` or `BLOCKED`; **never substitute invented values**.

Initial benchmark scenarios, prioritized:
- patient lookup by UHID/name/mobile across representative row counts;
- today's OP queue and appointment slot conflict under concurrent users;
- doctor workbench summary and consultation saving;
- IP bed board/admission/transfer race;
- OP bill calculation/post/cancel/refund retry;
- pharmacy batch FEFO/expiry-safe partial dispense and stock concurrency;
- purchase GRN/partial receipt and transfer;
- LIS order/result transitions;
- dashboard summary query count and frontend payload.

Every optimization PR/commit should include **hypothesis -> before evidence -> change -> after evidence -> correctness regression check**. Do not optimize only for synthetic throughput by disabling validation, authorization or transaction safety.

### D3: Career evidence and honest resume support

Maintain `docs/career/ENGINEERING_IMPACT.md`. This is an internal evidence ledger; it is not automatically public portfolio content. Every proposed bullet must list: exact personal contribution, problem, engineering action, before/after metric with repeatable test, artifact/commit reference, environment, and whether employer permits external disclosure.

Separate categories:
- Backend/PostgreSQL: query and payload reductions, SQL/transaction optimization, API performance, concurrency correctness.
- Platform/DevOps: containerization, CI/CD, monitoring/tracing, incident investigation, deployment reproducibility, backup restore drills, cost/resource improvements.
- Engineering ownership: actual end-to-end workflow implemented, architecture decisions, documented testing, stakeholder impact if verified.

Resume bullet template: `Optimized [exact HIS workflow] by [measured technique], reducing [metric] from [baseline] to [after] ([calculated delta]) under [documented workload], while preserving [test/invariant].` Another: `Built [observability/deployment/backup capability], demonstrating [measured verification outcome].` Leave placeholders until measured. Do not claim authorship of company preexisting UI, hospital workflows, the entire HIS, or unimplemented cloud architecture. Flag NDA/confidentiality before publishing code, data, hospital name or internal screenshots.

## E. Execution harness to get reliable Codex behavior

- Create a **short** repository-root `AGENTS.md` with non-negotiable rules: inspect source and approved docs before editing; never expose PHI/secrets; preserve UI and source truth; maintain prototype action parity; no fake persistence; do not invent metrics/policy; database naming provisional and isolated; tests and benchmarks required; end every slice with owner briefing; production changes require approval.
- Maintain `docs/CURRENT_STATE.md` as the restart checkpoint: source version, mode, last verified slice, modified paths/commits, command/test output, unresolved questions, benchmark location and next precise task. Keep it factual.
- Maintain `docs/PLAN.md` as dependency-ordered vertical slices with explicit acceptance criteria. Keep the task count reasonable. Avoid implementing all 313 handlers in one enormous edit.
- After a slice: run tests, compare expected and observed behavior, update parity matrix and impact ledger; checkpoint clean commits where permitted. Show real test command and exit code. If test tools are unavailable, report that limitation and do not state 'passed'.
- Perform a skeptical quality pass as if you were a second engineer: enumerate security, data integrity, race conditions, N+1, missing authorization, UI parity and test gaps; fix verified issues, then run critical end-to-end paths again. Do not present a self-review as independent certification.
- Consult official framework/database docs only when version differences or uncertainty matter; do not waste time adding arbitrary tools, abstractions, microservices or dashboards. Keep core modules cohesive and queries observable.
- Report after each interactive Codex run in this format:
  1. **MODE + verified progress** (and what is NOT done);
  2. **Workflow/architecture learned**, including one useful visual where needed;
  3. **Changes and actual tests** (paths, commands, results);
  4. **Performance measurements** with evidence or `NOT_MEASURED`;
  5. **Business/legacy blockers** labeled with decisions required;
  6. **OWNER BRIEFING** and 3 comprehension questions;
  7. **Next executable slice**, with checkpoint.

## F. Your first run must return these specific artifacts

During MODE 1, after fully inspecting `LIFE-HIS-Flash (9).html`, create/update:

1. `docs/HIS_SYSTEM_BLUEPRINT.md`: accurate conceptual map and 12-module overview.
2. `docs/END_TO_END_WORKFLOWS.md`: Mermaid journeys and explicit cross-module events.
3. `docs/MODULE_DEPENDENCY_MATRIX.md`: consumers/producers of each entity, event and module.
4. `docs/BUSINESS_RULES_AND_GAPS.md`: observed/proposed/client decision table.
5. `docs/prototype-parity-matrix.md`: source handler/feature -> API/DB/permission/testing status.
6. `docs/data-model.md` plus `docs/legacy-schema-mapping.csv`: normalized provisional entity relationships and pending legacy table mapping.
7. `docs/learn/HIS_FOR_OWNER.md`: teaching guide with examples, visuals, walk-through and quizzes.
8. `docs/metrics/README.md` and a blank, explicitly `NOT_MEASURED` evidence ledger with reproducible planned scenarios.
9. `docs/PLAN.md`, `docs/CURRENT_STATE.md`, and concise `AGENTS.md`.

End the first run by presenting: (a) one integrated patient journey Mermaid diagram, (b) one procurement-to-pharmacy diagram, (c) the five most dangerous cross-module inconsistencies, (d) what is directly verified vs assumptions, (e) the implementation plan and policy decisions required. Do not start coding the backend before the owner authorizes MODE 2. When authorized, use the earlier implementation plan and all requirements in this document, implementing and testing slice by slice.
