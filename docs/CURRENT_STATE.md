# Restart checkpoint

## ZOE-SVC-003 tariff comparison and workspace refinement

The synthetic 4183 review runs migration 023 in both preview databases. Add and Edit Service place the branch selector above Configure prices and Compare branches. Only explicitly linked tariff groups share comparison rows. Tariff Group Master permits authorized branch administration from its existing Administration entry. The build, six-file PostgreSQL and Chrome suite, and live Chrome verification exited 0. All 26 regression tests passed. The live verification captured the 1920×1080, 1600×900 and 1366×768 views in `test-results/service-workspace-enhanced`. The separate PostgreSQL restore matched 36 audit tables, 16 business tables and 23 migration checksums. [Model and review steps](SERVICE_CONFIGURATION.md#branch-tariff-comparison)

## ZOE-SVC-003 branch workspace · 9 December 2026

The finance review at port 4183 uses migration 022 in both synthetic tenant databases. Hospital A’s MAIN and BRANCH are available to the synthetic IT admin in one service form. The service code and billing configuration stay facility-local, and one save applies all submitted facility drafts and tariff revisions together. The Administration landing page contains Tariff Group Master. The service catalogue’s bulk revision action is a demonstration. The final build, live Chrome verification at 1649×929 and 1366×768, and the 26-test PostgreSQL and browser regression suite all exited 0. Both 4183 fixture databases were backed up before upgrade. A separate logical restore verified 35 history tables, 14 business tables and 22 migration checksums. Local screenshots and logs are in `test-results/service-workspace`. [Workflow and test commands](SERVICE_CONFIGURATION.md#branch-workspace)

## ZOE-SVC-003 Phase 1 · 9 December 2026

Migration 022 adds audited tenant-local service identities and explicit facility grants. Populated synthetic databases upgraded from 021 with identical service and tariff records. The build and six-file PostgreSQL and Chrome regression command exited 0 with 25 passed and zero skipped. The PostgreSQL 18.6 backup and restore matched 35 audit tables, 14 business tables and 22 migration checksums. The branch workspace awaits Phase 1 review. Testing used isolated synthetic environments. The running 4183 preview was checked for readiness and its databases were outside the migration run. [Model, API and verification commands](SERVICE_CONFIGURATION.md#zoe-svc-003-phase-1)

Group Master and Services & Tariff Master share the category filter on the 4183 review. Group Master displays counts and Services & Tariff keeps its search and server-side filtering. The web build and both focused Chrome tests passed.

## Services & Tariff Master · 2 December 2026

The 4183 review connects Services & Tariff Master to the existing PostgreSQL catalogue. Migration 018 adds six classifications, an optional accounting Service Group link, department and tariff fields, and a facility-scoped audit projection. The compact page supports server-side filters and pagination. Both synthetic hospitals are seeded. Employee-wise tariff mapping and bulk revision are pending. [Review and verification](evidence/services-tariff/README.md).

## Administration Group Master

Billing, Service, and Drug Groups now save to PostgreSQL through the connected V18 screen. Migration 016 creates facility-scoped groups with protected audit history and explicit staff permissions. Billing Groups are top-level pending PR's decision. Service and Drug Groups can nest within their type. All four ledger dropdowns use the signed-in hospital's chart of accounts. The 4183 upgrade did not import V18 sample groups. Billing behavior and Administration exports remain pending. [Scope, verification and owner exercise](evidence/administration-group-master/README.md).

## Accounts launcher

Accounts opens on two icon shortcuts for authorized staff. Group Master and Ledger Master have direct links at `#accounts/groups` and `#accounts/ledgers`. Each master retains its V18 controls and has a Back to Accounts link. Verified both shortcuts, browser Back, reload, narrow layout, and direct-link authorization in Chrome. The focused Accounts rerun passed all 8 tests, and the OP and Workbench browser regression passed.

## Doctor Workbench preview

The 4183 hospital preview opens Doctor Workbench from its sidebar. Its landing page shows compact icons for Vital Signs Capture, OP Consultation, and IP Consultation. Each icon opens a keyboard-accessible pending dialog. Clinical workflows and data connections remain pending. The V18 source stays intact.

## V18 Accounts parity correction

Accounts renders the V18 Group and Ledger masters against the existing hospital API. Migration 015 adds persisted report order, the Main Ledger flag, Additional Info, chart cycle protection and export-request history. Migration 015 was applied to both 4183 synthetic hospital databases during the parity correction. [Source comparison, tests and owner check](evidence/v18-accounts-parity/README.md).

## IT Admin access and operational Dashboard

Migration 014 gives the protected hospital IT Admin role access to the implemented Dashboard, OP, Administration and Accounts workflows. The 4183 synthetic review uses its existing databases and a real facility-level OP summary. The separate 4182 review remains on its historical checkpoint. [Review and evidence](evidence/it-admin-access/README.md).

## Finance Accounts review

The isolated `milestone/finance-accounts` worktree connects Group Master and Ledger Master to hospital-scoped PostgreSQL databases. Migrations 012–013 install the four system roots and the audited account masters. The synthetic review runs on loopback port 4183. The separate 4182 environment remains at the unified-demo baseline. Independent acceptance is pending. [Finance workflow and verification](evidence/finance-accounts/README.md).

## Unified synthetic demo · 25 November 2026

Use `lifehis demo` to open the dashboard on port 4182. Hospital staff and Company Super Admin reach their respective workspaces on the same port. Older local previews are stopped and their databases remain available as historical checkpoints. The owner DB tool reads Hospital A from the unified preview. [Demo commands and access](evidence/unified-demo/README.md)

## Super Admin operator review · 25 November 2026

The isolated `milestone/operator-refinement` branch has its own synthetic preview on port 4182. The review adds actionable status counts, an onboarding detail drawer and paged hospital activity. The 4181 fallback remains at `b7fbc3a`. [Recording steps and evidence](evidence/operator-refinement/README.md)

## Current integrated review · 24 November 2026

The `milestone/final-stabilization` branch serves its isolated synthetic review on loopback port 4181. Company onboarding, hospital Administration and OP run together with a separate PostgreSQL database per hospital. The review cluster uses tenant migrations 001–011 and the company control migration. Previews 4177–4180 retain their own versions and databases. Independent acceptance and production release remain pending. [Final walkthrough, status and evidence](evidence/final-stabilization/README.md)

## Historical checkpoints

**Mode** [OBSERVED] Mode 2, Slice 2 implemented and locally verified on synthetic fixtures. The owner accepted Slice 1 and authorized Slice 2 only. Slice 3 awaits authorization.

**Reference and accepted baseline** [OBSERVED] The original v14 HTML is 680,221 bytes with SHA-256 `2653117d3b518af4aaeb8ae954b38d4ab0924faa5f7b2e503534772739373127`. The v2 master is preserved. The Slice 1 source and original measurements are under [Slice 1 baseline](evidence/slice-1/README.md). The mobile index strategy, earlier UI audit and matched evidence are in [Slice 1 acceptance](evidence/slice-1-acceptance/README.md).

**Working scope** [OBSERVED] Scoped registration, appointment availability/booking/cancellation, retry-safe arrival, token queue and staff-only operational transitions. Migration 003 added dated slots, appointment security/integrity, transaction histories and revision/order backfill. [Test and measurement commands](evidence/slice-2/README.md) · [Journal](ENGINEERING_JOURNAL.md) · [Owner briefing](learn/SLICE_2_OWNER_BRIEFING.md)

**Verification** [OBSERVED] Local Chrome, Fastify and PostgreSQL passed 22 test results. Two workers measured median block p95 of 9.038 ms for the scoped schedule GET. See the [recorded baseline and source manifest](evidence/slice-2/README.md#performance-baseline).

**Pending** [CLIENT DECISION] Production roster/timezone/capacity, repeat-visit rules and no-shows, permissions, leave effects, notification/charging, legacy compatibility and deployment authority. [Policy record](BUSINESS_RULES_AND_GAPS.md) · [Remaining regressions](RISK_REGRESSION_TRACKER.md)

**Next executable task** [PROPOSED] On separate Slice 3 authorization, start from the existing exact encounter and token IDs, verify the source Workbench handoff and confirm authorship/sign-off rules for the synthetic consultation flow. Keep the original HTML and both baselines pinned. [Slice plan](PLAN.md)

## Administration-first checkpoint · 17 November 2026

The CEO prioritized Administration. The repository retains the completed local OP slices. The current Administration milestone is Service Center Master with database-enforced metadata and history. Begin with the [source audit](ADMINISTRATION_SOURCE_AUDIT.md), [Administration evidence](evidence/administration/README.md) and [owner walkthrough](learn/ADMINISTRATION_SERVICE_CENTER.md). Department Master awaits separate authorization.

## Administration Slice 2 checkpoint · Department Master

[OBSERVED] Department Master is implemented on the original v14 Administration screen and verified against an isolated synthetic PostgreSQL profile. [Demo](http://127.0.0.1:4176/#admin) · [Engineering evidence](evidence/department-master/README.md) · [Owner exercise](learn/ADMINISTRATION_DEPARTMENT_MASTER.md). The Service Center and OP baselines remain archived. [CLIENT DECISION] Confirm legacy department mappings and operational deactivation rules. Group Master awaits explicit authorization.

## One-schema audit checkpoint

Migration 006 is applied to the synthetic `department-demo` profile (app port 4176). Current history paths are `his.z_departments` and `his.z_service_centers`. The two older demo profiles retain migration 004. Use [migration evidence and reader examples](evidence/one-schema/README.md) to verify the environment.

## Administration Batch 1 checkpoint

The v16 Batch 1 synthetic preview on port 4177 uses a separate copy upgraded through migration 009. See [ownership](batch1/OWNERSHIP.md), [developer handoff](batch1/DEVELOPER.md), [owner acceptance](batch1/OWNER.md) and [verified evidence](evidence/batch1/README.md). Company Super Admin development waits for Batch 1 acceptance.

The Audit Log uses the v16 four-column screen with plain-language summaries. Search covers loaded events and **Load older events** extends it. The audit API and PostgreSQL history are unchanged.

## Administration and OP closure checkpoint · 20 November 2026

The closure branch fixes LAN-compatible registration and appointment retries, clears stale patient selections, connects patient lookup and check-in to the next reception step, and keeps IT Admin OP access read-only. Migration 011 extends the Administration Audit Log's approved master-change projection. It keeps protected history in `his` and applies only in the synthetic milestone environment. [Milestone evidence and reviewer steps](evidence/administration-op-closure/README.md).

The closure is the owner's tested review baseline at `58d6684`. The LAN and review builds use their original migration ledgers.

## Synthetic SaaS integration pilot

The isolated `pilot/multi-hospital-saas` branch verifies two customer databases behind one Fastify app without touching the existing preview. See [evidence and reproduction](evidence/saas-pilot/README.md) and the [owner walkthrough](learn/SAAS_PILOT_OWNER.md). Production approval and Batch 1 tester acceptance remain pending.

## Automatic audit setup pilot

The `pilot/automatic-audit` branch adds migration 010. Later migrations default to creating audit history for each new `his` business table. Approved exceptions keep metadata and omit history. See [the developer examples and test evidence](evidence/audit-defaults/README.md). The existing LAN preview remains on its current migrations.

## Controlled SaaS integration

The separate integration worktree combines the existing OP and Administration app with the verified tenant router and managed audit setup. It runs two disposable hospital databases on one PostgreSQL server, with migrations 001–011. The loopback review is on port 4179. See [verification and reviewer instructions](evidence/saas-integration/README.md). Independent acceptance and Company Super Admin remain pending.

## Company Super Admin onboarding

A separate persistent synthetic preview on port 4180 adds company authentication, customer registration, a private provisioning worker, validation, explicit activation, retry and an auditable Activity Log. An activated hospital uses the existing Administration and OP app. The original v16 reference and the prior previews are preserved. Independent review is pending. [Evidence and reviewer instructions](evidence/company-onboarding/README.md)
