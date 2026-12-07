# Controlled v18 reconciliation — 2026-12-02

Starting branch `milestone/finance-accounts`, HEAD `52d3967`. Preserved the incoming Billing Group work: generator/service/test edits, migration 017 and its evidence. No original prototype changes. Local reference `/home/anas-safia/Downloads/LIFE-HIS-Flash (18).html`, SHA-256 `281e70aed991e52c4e318e858ac83a4dfec92e22750ef3a22b4691252dd7c082`.

## Reconciliation register

| Screen | Discrepancy | Class | Decision / evidence |
|---|---|---|---|
| Hospital Dashboard | Simple horizontal progress bars and workspace links ahead of operational chart | B | Restore department vertical chart and side summary composition using existing live endpoint; keep workspace links below chart. Prototype, before and after captures at 1649×929 and 1024×768. |
| Hospital Dashboard | Prototype IP beds/revenue/lab metrics absent | D | Keep real OP visit/waiting/appointment/completion cards; explicitly describe unsupported modules. No fake figures, sparklines or trend percentages. |
| Hospital Dashboard | This week/month controls absent | D/E | Current API supports today's facility date only; retain Today semantics and working Refresh. No nonfunctional period buttons. |
| Administration Group Master | Sparse table | C | Add distinct per-hospital billing/service/drug groups, hierarchy, inactive example and eligible ledger mappings through APIs. |
| Administration Group Master | Left hierarchy sidebar absent | A | Preserve explicit owner removal; browser regression asserts absence. |
| Billing Group | Parent selection restriction | A / latest requirement | Incoming owner-requested v18 restoration retained; searchable parent tree and migration 017. |
| Group Master | OP/IP discount fields | A | Preserve owner instruction to retain all four mapping fields. |
| Accounts / Doctor Workbench | Compact icon landing pages | A | Preserve explicit reviewer instruction replacing big cards. Workbench remains preview. |
| Ledger Master | “1 custom” label mistaken for one total option | E / no data loss | Preserve prototype behavior; 37 reference types plus Medical Equipment custom type exist in A. |
| Service Center / Department | Examples previously browser-only | C | Add related synthetic diagnostic center/department and inactive counter, without importing prototype identifiers. Existing records preserved. |
| Services/tariffs, full HR, inventory | Prototype screens exceed current backend | D | Do not seed fake transactional records or implement excluded workflows. Existing delegated state retained. |
| Company Super Admin | Operational console differs from prototype commercial dashboard | A | Preserve approved onboarding refinements and company security separation. No commercial seed figures. |

## Opt-in dataset

Run from the project directory with the existing finance preview running:

```sh
node scripts/seed-review.mjs --finance-review
```

The script refuses other arguments. It targets port 4183 and the `.finance-preview` cluster only, verifies canonical data directory, actual database, immutable customer identity/ready marker and authenticated `/me` hospital identity. Secrets are read privately from existing local files. Normal startup and migrations do not call this script.

All business writes use authenticated existing APIs, existing transaction boundaries, validation and triggers. Existing code/name records are reused; records are never reset. Failed partial runs can resume. API transactions commit per entity, not one giant cross-hospital transaction. Synthetic prefixes `RVA-` and `RVB-` distinguish the datasets. Contacts begin with `000`; no real patients.

Each hospital receives two service centers (one inactive), a linked diagnostic-support department, diagnostic-income and patient-discount ledgers, five administration groups (billing, service parent, service child, drug, inactive service), and a reception scenario. Ten new patients in A, six in B, with visits distributed among existing available consultants. One own-seed token completes, another skips, remaining tokens wait. A future appointment uses an available real slot when one exists. Each hospital also has two clearly labelled non-default SOAP templates (active/inactive) attached to its synthetic department, and one inactive manual Visit Type with no charging rule. Existing published schedules/staff/roles/configuration are reused; no full HR, tariffs or inventory seeding.

Dates come from the authenticated facility schedule (`today`) and tomorrow's calendar date. Initial registrations remain on their creation date; repeat runs do not shift old visits or fabricate historical activity. For review on a later date, create new visits through OP or extend an explicitly dated scenario; this script does not rewrite yesterday into today. No automatic background injection.

`seed-first.json` includes the first fully successful run (A had already been populated during recoverable development attempts); it is not a pristine pre-seed snapshot. `seed-repeat.json` proves repeated business counts are unchanged. `seed-verified.json` adds row hash preservation using facility + record ID (important because department IDs repeat across facilities), creation metadata completeness, actual audit INSERT counts and opposite-hospital group absence.

Creation metadata is filled by the existing triggers. Last-update metadata is NULL for newly inserted rows until the first update, as defined by migration 004; the script does not invent an update to fill it.

Development failures were corrected: schedule query uses `day`, not `date`; Reception cannot read the dashboard so verification signs in as IT Admin; preservation hashes must include facility scope. These failed attempts committed valid prior API operations; reruns reused them.

## Dashboard integrity

`server/repositories/reads.ts:ReadRepository.dashboard` already aggregates facility-local today's OP visits through encounters/departments, Waiting/Done tokens and non-cancelled appointments in one query. No aggregation/API change or extra polling was needed. `web/shell.js` renders those values with a vertical department chart and reception overview. Today is explicit; no unsupported clinical/financial metrics are presented as operational facts.

Measured dataset values on 2026-12-02: A = 11 OP visits (8 Cardiology + 3 General Medicine), 10 waiting, 1 completed, 1 non-cancelled appointment today. B = 7 visits (5 + 2), 6 waiting, 1 completed, 1 appointment. Tomorrow's seeded appointment is intentionally excluded from today's metric. The SQL checks reconcile visits, token counts and department sum. Browser captures record displayed metrics separately.

## Reproduction and evidence

```sh
npm run finance:preview
node scripts/seed-review.mjs --finance-review
node scripts/capture-review.mjs after
npm run build
node --test --test-concurrency=1 tests/*.test.mjs
```

Only start the preview when 4183 is free; never run a second launcher against its existing PostgreSQL directory. Test suites create disposable environments. The browser capture uses installed Chrome and existing local private login material; screenshots never contain login passwords.

Review URL: http://127.0.0.1:4183/#dashboard . Administration: `/reference-admin.html?master=Group+Master#admin`; Accounts: `/#accounts/ledgers`. Safe aliases `it-admin`, `it-admin-b`, `reception`, `reception-b`; passwords stay in local `finance-test-credentials`.

Pre-change full suite: 60 tests, 43 passed, 14 failed, 3 skipped (`baseline-tests.txt`). The first Finance assertion still expected 16 migrations, causing dependent assertions to cascade; SaaS and historical-upgrade fixtures also needed migration 017 reflected. The Group Master browser assertion still required no Billing parent selector. These assertions/fixture exclusions are updated to match the approved existing migration, without changing historic migrations or weakening runtime rules.

Final results and screenshot verification are recorded alongside this file. Independent tester/reviewer acceptance remains pending. This is a focused dashboard/data reconciliation, not certification of exact parity across every prototype module.

## Final observed verification

- `npm run build`: exit 0; transcript `build.txt`. Existing Vite large-chunk warning remains; no optimization claim.
- Full run `node --test --test-concurrency=1 tests/*.test.mjs`: 60 tests, 56 passed, 1 failed, 3 skipped (`final-tests.txt`). Failure was the browser's exact old heading selector, not a failed registration or SQL mutation. Updated to the restored v18 title.
- After that correction, `node --test --test-concurrency=1 tests/browser.test.mjs tests/dashboard-reconciliation.test.mjs`: 2 passed, 0 failed, 0 skipped (`focused-final-tests.txt`). Includes the complete browser registration/restart/authorization journey and new genuine-empty-facility → persisted registration → Refresh → populated chart at 1024×768. The entire suite was not rerun again after the selector-only correction; report these runs separately.
- Three existing optional checks skipped: untouched-v16 company reference capture, v16 source/master layout capture, and logical backup/restore rehearsal. No new recovery claim.
- A preceding run was externally terminated (exit 143) before completion; retained as `interrupted-regression.txt` rather than represented as a passing run.
- `node scripts/capture-review.mjs after`: exit 0. Actual Chrome at 1649×929 and 1024×768; displayed metrics match the authenticated API, Refresh returns 200, no document horizontal overflow; independent B context displays its own dashboard. Group hierarchy sidebar remains absent. Ledger dropdown in A contains 39 options including the placeholder (38 saved types).
- `node scripts/seed-review.mjs --finance-review`: repeated successfully. `seed-verified.json` shows identical before/after business counts, unchanged hashes for existing scoped business rows, all five new group creation metadata records complete per hospital, five actual audited INSERTs per hospital, and no opposite-hospital review-group prefix. Config fixtures also repeat without duplication.
- Final table inventory is `database-counts-final.json`; `database-counts.json` is the earlier capture before configuration examples were added. Totals A/B: service centers 11/11, departments 5/5, account groups 8/4, ledgers 5/2, administration groups 8/5, patients 17/13, all-date visits/tokens 13/9, appointments 4/4, SOAP templates 2/2, custom hospital visit-type rows 1/1. These totals differ intentionally from today's dashboard counts.
- Preview encountered an administrator-command PostgreSQL shutdown during the verification session. Restarted the same profile without reset; health, browser captures and repeated SQL preservation checks passed afterward. The origin of that shutdown is unverified; no automatic recovery guarantee is claimed.
- Original HTML final hash unchanged. Migrations 001–016 unchanged; preserved incoming 017 restores Billing hierarchy. Dataset/chart work requires no additional schema migration. Credentials remain private and no real patient data was used.

## Owner review

Open Dashboard and Refresh; compare 11 visits in A versus 7 in B. Open Group Master and filter Billing / Service / Drug, search `RVA` or `RVB`, inspect the child and inactive example. Open Ledger Master and inspect income/discount examples and its full Account Type list. Open SOAP and Visit Type configuration to see labelled examples. Use OP queue to inspect Waiting/Skipped/Done and the appointments screen for tomorrow's booking. These are synthetic records, not hospital policy defaults. Independent acceptance remains pending.

Scope limitation: dashboards and the populated Administration/Accounts/OP states above were investigated. Full clinical/billing/inventory implementations and exact every-screen prototype equivalence are not asserted. Existing staff/roles/published schedules and historical records were reused rather than overwritten. The manual Visit Type is inactive and does not introduce automatic OP eligibility rules. No SaaS architecture, commercial behavior, HR workflow or clinical consultation was added.

Git handoff: changes are staged on `milestone/finance-accounts`; HEAD remains `52d3967`. Commit creation was blocked because Git has no configured author identity. No author name/email was invented or Git configuration changed. Source, migrations, tests and evidence remain safely in the working tree/index for review.
