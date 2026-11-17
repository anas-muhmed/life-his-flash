# Department Master · engineering evidence · 2026-11-17

[OBSERVED] Administration Slice 2 only, on synthetic data. Baseline: `3046dde` (v14 connected Administration), retaining `242c19f` (audit foundation). [CEO update](CEO_UPDATE.md) · [Owner walkthrough](../../learn/ADMINISTRATION_DEPARTMENT_MASTER.md).

## Prototype source and dependency audit

Inspected the actual Downloads reference `LIFE-HIS-Flash (9).html`, v14, not a reconstructed screen. SHA-256: `2653117d3b518af4aaeb8ae954b38d4ab0924faa5f7b2e503534772739373127`.

| Source area | Observed and disposition |
| --- | --- |
| `MASTER["Department Master"]`, lines 3698–3706 | Code, name, three types, required mapped Service Center chosen from active centers, optional free-text HOD and active switch. Columns: Code, Department, Type, Service center, HOD, Staff, Services, Status, edit action. |
| `ADMIN_FEATURES`, `masterView`, `SCREENS.admin`, lines 3740 onward | Department is the second of ten cards. Reuse the original Administration cards, navigation, header, rendered table, search, banners, forms, switches, typography and styles. The search matches code, name, HOD, or center name. |
| `mAdd`, `mEdit`, `mSave`, `mToggle`, lines 3771–3815 | The prototype clones the current record, validates required data and normalizes code to uppercase; code/name duplicate checks are case insensitive. Add, edit and status toggle now write to the API. Modal fields and status commit together; the row switch also changes status. Stale edits fail on revision mismatch. The prototype demo's local-only mutation and success feedback are replaced for this master. |
| OP / IP / clinical consumers | Registration and appointment screens read department and doctor lists (lines 1350–1621); IP admission matches departments and consultants (lines 1771–1838). Prototype Employees, Services & Tariff, SOAP and OPD Scheduling also consume department identity. This slice does not connect those remaining prototype cards or implement IP/clinical modules. |

## Implementation and boundaries

- `db/migrations/005_department_master.sql`: extends existing `his.departments` with scoped unique code and case-insensitive unique name, prototype type, optional HOD stored as text, and revision. The original primary key `(facility_id,id)`, scoped center FK `(facility_id,service_center_id) → his.service_centers(facility_id,id)`, employee FK and encounter/consultant composite relationship remain in place. Existing codes known from the source are assigned to matching seed IDs and names; otherwise the stable legacy ID supplies a provisional code. IDs, existing names and existing token prefixes are preserved.
- `server/repositories/departments.ts`, `server/services/departments.ts`, `server/app.ts`, `server/contracts.ts`, `server/domain.ts`: list/search (code/label/HOD/center), code cursor, create, edit and status under `/api/v1/admin/departments`. IT Admin grants are facility scoped. Self-reported staff data is not trusted. The mutation locks the target department for revision checks and the active center while validating its eligibility. PostgreSQL also enforces the center FK, the existing active-center rule and duplicate constraints. Inactive and cross-facility center IDs are rejected for admin mappings.
- A PostgreSQL trigger blocks deactivation when any employee still references the department, including inactive employees. Appointments and rosters reference employees; encounters bind department plus consultant through the employee key. No records are detached or rewritten. Existing Service Center dependency rules remain unchanged. Existing historical rows with missing information are not invented; nullable legacy values are permitted at migration while new admin writes require type and a center.
- `db/administration-fixtures.sql`, `scripts/local-runtime.mjs`: add the permissions and enable existing parity fixtures for the independent `department-demo` profile. `server/repositories/reads.ts` and operational services skip or reject new admin-only departments lacking a queue prefix; no prefix or staff assignment is invented. Existing OP departments retain their prefixes. Future controlled employee reassignment must coordinate with deactivation before that write path is enabled.
- `web/reference-admin-bridge.js`: connects the v14 Department configuration and renderers to the API. Admin data comes from PostgreSQL; the original persistence is disabled on this screen. Genuine staff counts are facility scoped. The Services column says **Pending**: `his.services` has a center FK but no department FK; counting by shared center would be incorrect. Legacy null type/center are also shown as Pending. Other Administration cards and header actions keep the existing unavailable behavior.
- The physical table names remain provisional. See the [legacy mapping](../../legacy-schema-mapping.csv). No production data or existing local demo profile was upgraded. Rehearse legacy code/name collisions and agree on mappings before an import or legacy migration.

## Audit proof

Reused `metadata_stamp` and `history_capture` from migration 004. Fastify supplies verified actor/person and facility, HTTP peer, and request ID through transaction-local context on the checked-out client. Stable IDs and canonical timestamps accompany the four creation fields and four update fields. Split date/time use UTC; update metadata begins on first UPDATE and creation metadata is preserved. Direct supported database writes use DB principal and connection provenance; see [Administration audit architecture](../../ADMINISTRATION_ARCHITECTURE.md). No audit permissions or retention rules changed.

The PostgreSQL regression reads the exact current row and `audit.z_departments`. For one synthetic department it verifies four committed events:

| Event | Verified old → new |
| --- | --- |
| INSERT | No prior row → Imaging Services, Dr. Demo One, active |
| UPDATE | Imaging Services / Dr. Demo One → Imaging Annex / Dr. Demo Two |
| UPDATE | Active → inactive |
| UPDATE | Inactive → active |

Every committed event had actor ID/name, source IP, request ID, transaction ID and authenticated HTTP peer provenance. The failed audit write was induced by a temporary CHECK constraint **only inside a disposable database**. Fastify returned 500; the live values and revision stayed unchanged; no fifth event was present. The test also checked creation metadata was identical after edit and the last-update fields were populated.

## Actual results

- [Final test transcript](final-test-run.txt): npm exit 0; 26 passed, 0 failed, 0 skipped. Includes Service Center, OP registration/appointments/queue, existing mobile index, repeatable migration with original department IDs/prefixes intact, permission denials, facility-scoped duplicate codes, audit failure rollback, inactive/invalid center denial, stale revision and dependency block. An initial exploratory Chrome assertion waited for the row under the old HOD search after an edit; corrected the assertion to verify both disappearance and discovery under the new HOD.
- [Live demo schema transcript](demo-schema.txt): health and readiness succeeded; a read-only connection confirmed the database version, migration ledger, foreign keys, audit and business triggers, and fixture totals.
- [Chrome comparison output](chrome-comparison.txt): Chrome 156 at 1649×929 and 1024×768, ten original cards in one row at both sizes; matched form fields in original and connected. Visually inspected same-viewport pairs: [reference table](reference-department.png) / [connected table](connected-department.png), [reference modal](reference-department-modal.png) / [connected modal](connected-department-modal.png). Connected differences are the real signed-in staff, smaller seed dataset, code order, zero true staff counts where applicable and Pending data (not a pixel-identical data screenshot). Chrome also verified reload, independent IT Admin session, HOD search/edit, Space on the row switch, and reactivation. The original's sidebar demo counts are not copied as operational counts.
- Smoke timing from the final test: Ubuntu 26.04.1 LTS, x86-64 Intel i5-6300U, Node 24.22.1, embedded PostgreSQL 18.6, Chrome 156. Fresh synthetic MAIN/BRANCH fixtures: MAIN started with three departments and eight centers; one active department per facility was added during the run. One observed request per operation at serial client concurrency. The in-process instrumentation sums query durations, so parallel list queries can sum to more than request wall time. Audit triggers are included in the write, and audit cost was not measured separately.

| Request | Wall time (ms) | Summed DB timing (ms) | Tracked queries |
| --- | ---: | ---: | ---: |
| Search by HOD | 9.65 | 11.162 | 4 |
| Create | 15.03 | 12.149 | 6 |
| Edit | 13.57 | 9.707 | 7 |
| Deactivate | 10.40 | 7.678 | 6 |

These are smoke samples, not percentiles or claims about throughput or improvement. No meaningful bottleneck was identified in this run. The current relation size cannot support scaling conclusions.

## Demo

[Running local demo](http://127.0.0.1:4176/#admin), synthetic profile `department-demo`. Sign in as `it.admin@lifehis.test` and choose **Department Master**. Existing pgAdmin/owner shortcuts may point to the separate 4174 database.

```bash
cd ~/LIFE-HIS/app
node -p "require('../work/lifehis-slice1/department-demo/credentials.json').staff['it.admin@lifehis.test']"
```

The command shows the synthetic login password only in your terminal. Only if the demo is stopped, restart it from the same directory with `HIS_LOCAL_PROFILE=department-demo PORT=4176 npm run local`. Regenerate evidence from that directory with:

```bash
sha256sum "$HOME/Downloads/lifehisflash9/LIFE-HIS-Flash (9).html"
set -o pipefail
HIS_DEPARTMENT_EVIDENCE_DIR="$PWD/docs/evidence/department-master" npm test 2>&1 | tee docs/evidence/department-master/final-test-run.txt
node docs/evidence/department-master/compare.mjs | tee docs/evidence/department-master/chrome-comparison.txt
curl -fsS http://127.0.0.1:4176/health
```

## Domain decisions still owed

[CLIENT DECISION] Confirm which staff references should prevent deactivation permanently, the handling of historical labels after a rename, the queue-prefix assignment workflow and the legacy department-to-service crosswalk. Confirm whether HOD should later link to an employee; current behavior stays free text. No Group Master work.
