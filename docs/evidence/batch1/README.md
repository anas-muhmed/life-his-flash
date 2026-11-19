# Batch 1 engineering evidence

Start commit `a9a841c`. Foundation commit `086b780`. Tested on Node 24.22.1, PostgreSQL 18.6 and Chrome 156, using exclusively synthetic data. Company Super Admin is a denied boundary. Inventory transactions, financial masters/tariffs, full HR, IP Chart implementation and other clinical work are delegated.

## Verified deliverables and limits

| Surface | Implemented and tested | Pending |
| --- | --- | --- |
| v16 Administration and both master screens | Actual v16 landing and list/form templates, 16 tile labels, scoped real data, type/area changes, filters, new-code validation, preserve unchanged legacy code, search, add/edit/status. Prototype files are unchanged. | Inventory store catalog and write semantics, legacy crosswalk and any enterprise-wide change. Pills and selectors are disabled until a verified store source is approved. |
| Audit developer workflow | Installer, CLI and compliance test. Metadata, history, INSERT/UPDATE/DELETE, rollback, partially configured input, invalid schema detection, missing context, repeat application, preserved rows and extra-column capture. | No approved retention cleanup or support for partitioned business tables. |
| Role configuration and mapping | Stable key registry, distinct View/Create/Manage keys where existing contracts use them, scoped editable roles, built-in role preservation, assignment and revocation against existing identities. The synthetic chart feature is discoverable, defaults denied, is grantable and revocable, and exposes no chart data. | Approve delegation rules for each future feature. No company identity exists in this batch. |
| Hospital Settings, Follow-up, Visit Type | Persisted facility display name, 1–365 day duration; manual visit types, built-in display overrides and activation protection. Settings and visit edits respect revisions. | Legal/tax/business date/numbering/time-zone edit policy and downstream clinical classification or tariffs. |
| SOAP and OPD Scheduling | Scoped templates and unique active defaults. Weekly schedule fields, 10/15/20/30-minute durations, safe publish for absent dated roster, leave/reopen, booking dependency checks. | Applying SOAP to the actual encounter is clinical ownership. Scheduling templates do not rewrite existing days or appointments. |
| Administration Audit Log | Scoped persisted events in the v16 Time, User, Module and Event layout. The search matches visible staff names, modules and event descriptions across loaded history. Load older events adds the next page. Includes approved projections from registrations, both masters, roles, mappings and configuration. Patient snapshots and SOAP text are withheld in this read model. | Expand projected source coverage with module owners. Raw history remains available through authorized database access. |

## Database preservation

[Upgrade terminal output](upgrade.txt) starts with 20 histories and 369 events under migration 006. After applying 007–009 to a physical copy, there are 24 histories and 372 events. The three extra events are the seeded IT Admin capability grants. Every preexisting history prefix matched by event ID, count and row digest, and the original test department matched by ID and fields. Starting in different processes and different DB directories preserves the original stopped profile. The [restart check](restart-check.txt) saved a synthetic display name, stopped PostgreSQL and Fastify, restarted the same preview without seeding, then verified the value, actor and original test department.

## Tests and visual parity

[Final integrated test transcript](final-test-run.txt) records 31 passed, 0 failed and 0 skipped. It includes service center and department Chrome workflows, matching source comparisons, a connected configuration and Role Master browser flow, SQL migration upgrade, direct HTTP authorization, protected history, and all historical registration and appointment checks.

[Targeted browser rerun](final-ui-hardening.txt) passed after serving stored role labels as text in the role list and heading.

[1649×929 comparison](comparison-1649.png) · [1024×768 comparison](comparison-1024.png). Each includes the same v16 source and connected landing, list and create-dialog views. Fixture counts differ from the reference and the copy displays facility scope. The disabled store control has no invented options. Configuration and access screens adapt the v16 components to the approved fields; the images make no pixel-parity claim for delegated areas.

## Audit CLI measurement

Command: `node bench/audit-table.mjs`. [Raw NDJSON](audit-benchmark.ndjson) contains environment and all 16 measurements. The experiment alternated manual and automated order in 8 paired runs on one disposable PostgreSQL cluster. It timed transaction begin through commit, including identical business table creation. It did not measure developer typing, review or deployment overhead.

| Method | Setup SQL statements, excluding identical table creation and transaction control | Median execution time |
| --- | ---: | ---: |
| Manual using existing helper plus explicit DDL | 6 | 14.121 ms |
| Shared installer | 1 | 11.386 ms |

Every run produced 12 business metadata columns, one history table, 27 history columns and five triggers. All 16 passed compliance. Reapplying the installer reported zero pending changes in every case. The time difference is a local sample, with some individual timings slower; the reproducible reduction is five explicit setup statements. [Actual check/apply and generated SQL output](audit-cli.txt) shows the workspace CLI checked all 24 targets and reapplied twice without changing them.

No owner acceptance has been recorded. Follow the [owner exercise](../../batch1/OWNER.md), [API and developer handoff](../../batch1/DEVELOPER.md) and [tenancy ADR and ERD](../../batch1/ARCHITECTURE.md).
