# Administration Group Master

## Decision and scope

The Administration screen shares one model for Billing, Service, and Drug Groups. The records are facility-scoped inside the hospital's verified PostgreSQL database. The chart of accounts remains hospital-wide inside that database. These choices retain the current isolation model and keep IDs stable. A later approval to allow Billing Group subgroups can change the hierarchy constraint and UI without replacing records.

Billing Groups currently have no parent. Service and Drug Groups support parents of the same type in the same facility. A group cannot become its own ancestor. An active child requires an active parent. The database serializes hierarchy writes so two simultaneous moves cannot create a cycle. Codes are unique within the facility, and names are unique case-insensitively within a type and level. Updates use a revision to guard against overwrites from stale screens.

The Accounts mapping section keeps four optional references to real ledgers. Income choices come from the chart's Income root. Discount candidates follow the supplied V18 name or chart-path convention for discount, concession, or rebate. Staff explicitly choose the ledger. A new mapping needs an active eligible ledger. Existing references remain visible if a ledger is retired or reclassified. Blank fields can show the nearest parent's mapping in Group Master. This slice leaves Service Master mappings, actual bill grouping and posting, and Administration exports pending. Confirm Billing Group subgroup policy and the patient bill's itemization separately.

## Implementation and legacy names

| Layer | Interface or object |
| --- | --- |
| Browser | Administration → Financial & Tariffs → Group Master, generated from the pinned V18 controls |
| API | GET and POST /api/v1/admin/groups, POST /api/v1/admin/groups/:id/edit |
| Permissions | admin.groups.view and admin.groups.write, explicitly granted to the built-in IT Admin role |
| Repository | server/repositories/administration-groups.ts maps provisional physical names to stable API fields |
| PostgreSQL | his.administration_groups, his.administration_group_ledger_options, and protected his.z_administration_groups |
| Audit Log | his.administration_group_audit supplies the scoped event projection, joined with the existing Admin audit feed |

The migration runner provisions metadata and history when it creates the table. Business changes and history share the same transaction. The existing Audit Log shows creation, updates, activation, deactivation, and changes to the name, type, parent, or ledger mappings. Legacy table and column names can be mapped in the repository with a reviewed migration when the company supplies them.

~~~mermaid
flowchart LR
    A[V18 Group Master] --> B[Fastify checks staff and facility]
    B --> C[(Hospital PostgreSQL)]
    C --> D[Facility groups and eligible hospital ledgers]
    C --> E[Protected group history]
    E --> F[Administration Audit Log]
~~~

## Verification and owner check

Run npm run build, then node --test tests/administration-groups.test.mjs tests/administration-browser.test.mjs. The tests create disposable synthetic databases. The browser exercise creates all three types, saves four ledger mappings, shows inherited choices, edits and deactivates a subgroup, and reopens the saved row after refresh and from a second session. The API evidence covers read-only permissions, cross-facility denial, invalid references, duplicate create and opposite-move races, stale revisions, and audit rollback. The SaaS test separately checks records and audit isolation across two hospitals.

In the 4183 review, use the synthetic IT Admin to create BG-RAD as a top-level Billing Group. Create SG-LAB as a Service Group, then add SG-HAEM beneath it. Refresh the screen and find SG-HAEM by code. Open Audit Log and search for the group name. Either leave ledger mapping blank or create a synthetic Income ledger in Accounts first. The installed review fixtures contain zero eligible Income or Discount ledgers in both hospitals at migration time.

Check your understanding. Why does Billing Group hide the Parent picker? Where does a blank mapped account inherit from? What happens if PostgreSQL cannot write the audit event?

The complete final regression ran with the native PostgreSQL 18 tools for backup/restore and temporary directories for the optional Chrome evidence. It passed 60 tests with zero failures or skips. Early runs exposed two outdated expectations for the Workbench preview and the migration ledger length. Both assertions were corrected before the complete rerun. See the [test log](regression.txt).

The [4183 migration evidence](preview-migration.jsonl) records 16 applied migrations, 29 audit-covered tables, and matching before/after fingerprints across 12 existing business and history tables in each of the two synthetic databases. The V18 sample data was excluded. Chrome smoke checks confirmed that both hospital IT Admins could open the connected screen after restart.

### 2026-12-02 — Restore v18 Billing Group hierarchy for owner review

Owner requested the prototype baseline before further policy feedback. Removed the earlier top-level-only Billing Group adaptation from the generated frontend and service. Added migration `017_billing_group_v18_hierarchy.sql` to remove only the corresponding CHECK constraint; migration 016 remains unchanged. Same-type/facility foreign keys, cycle protection, active-parent guard, metadata and audit triggers remain enforced. The previously requested removal of the left hierarchy sidebar remains in place.

Verification: `npm run build && node --test tests/administration-groups.test.mjs` exited 0: 1 passed, 0 failed, 0 skipped. Regression now creates nested billing groups and rejects a billing cycle and a cross-type parent. Applied through the existing checksummed migration runner to the finance preview databases only. Hospital A group/history counts stayed 3/3; Hospital B stayed 0/0. Brave UI check on port 4183 confirmed Billing Group displays the v18 searchable Parent Group tree, its top-level option, and Demo Laboratory as a selectable parent. All four income/discount mapping fields remain visible. No new demo records were created during this verification. Independent owner review pending.
