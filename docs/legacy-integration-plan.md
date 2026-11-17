# Legacy HIS compatibility plan

[CLIENT DECISION] Select the intended boundary and provide sanitized schema evidence approved by its owner. No legacy connectivity or physical table names have been supplied. [Mapping CSV](legacy-schema-mapping.csv)

| Option | [PROPOSED] approach | Verification gate |
|---|---|---|
| Fresh PostgreSQL with familiar names | Rename new tables/columns by versioned migration, or keep domain mapping in repository. If identifiers differ only in spelling, use a tested rename and reverse migration. | Diff structure and keys. Migration rehearsal, rollback, CRUD and comparable plans/benchmarks. |
| Read legacy alongside new system | Approved read-only snapshot/adapter or compatible view, scoped access, external IDs and status mapping, explicit authority and freshness. | Query load on safe environment, normalized IDs/collation/zone, no writes or unintended PHI replication. |
| Import historical data | Versioned extraction → staging → transformation → reconciliation, quarantine unmapped rows and report duplicates. Preserve original IDs via provenance crosswalk. | Repeatable with no double insert, referential/amount/count reconciliation by period, privacy approval, backup and rollback rehearsal. |
| Share production tables | First define data owner, writer and transaction boundaries, shared triggers/locks/sequence collisions and compatibility constraints, then decide whether possible. | Separate explicit authorization, impact assessment on existing HIS, coexistence test and controlled recovery. No automatic live rename. |

## When the schema arrives

1. Record extract source, permitted access, versions and scope. Prefer metadata, DDL and anonymized format examples. Never request real patient rows or passwords in chat.
2. Compare names, types, encodings/collation, nullability/defaults, keys/FKs/unique indexes, code lists/statuses, constraints and soft-delete behavior, dates/timezone/DST/precision, views, permissions/ownership, sequences, procedures and triggers. Analyze overlaps, old writer behavior and history retention.
3. Record per-row disposition and transform in CSV, prove ID provenance and avoid guessing unspecified values. Produce a migration impact report and approval checkpoint before any destructive change.
4. Choose repository adapter, compatibility view or migration with dependency/cost evidence. Run complete affected CRUD/REST flows, authorization and concurrency, financial/lot reconciliation, before/after performance with equivalent fixtures, and rollback or forward recovery. Prove historical reads remain coherent. PHI import and production integration need separate permission and backups.

## Slice 1 checkpoint

[OBSERVED] The migration implements private provisional his names. The CSV identifies the actual Slice 1 PKs without implying legacy compatibility. Runtime SQL identifiers are confined to repository/query and migration code. Future changes require a column/type/status/constraint and performance comparison under the same contract. No older HIS metadata or live access was provided.

## Slice 2 checkpoint

Doctor roster/date, appointment claim, OP queue and their transition histories are physical PostgreSQL tables with provisional names. The scheduling, registration, read and queue repositories own SQL. The service contracts depend on scoped logical IDs and statuses. For a legacy adapter, first map the identity of a slot (facility, doctor, service date, local time), appointment status values and which legacy writer owns a claim. Preserve the immutable appointment-to-encounter linkage, legacy token code and queue order separately. Replay and competing writes must be verified across both systems before enabling a shared writer. External names and compatibility remain PENDING. [Updated mapping](legacy-schema-mapping.csv)

## Administration foundation

`his.service_centers` uses a UUID with scoped code/name uniqueness and a facility-composite FK destination. Current Department and Service rows can retain a null mapping until the legacy relationship is confirmed. A legacy reference might provide a business code instead of a UUID. A compatibility adapter must resolve the facility and stable center identity before applying a relationship. Keep migrations versioned and verify duplicate handling and audit provenance on an isolated upgrade.
