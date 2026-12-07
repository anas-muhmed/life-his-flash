# One-schema audit migration

The project team confirmed that business tables and generated history belong in `his`. Migration [006](../../../db/migrations/006_single_his_audit_schema.sql) moves the 20 `audit.z_*` tables with `ALTER TABLE … SET SCHEMA`. PostgreSQL moves the related indexes and owned identity sequences. It moves and renames seven functions under `his.audit_*` while retaining their OIDs, and updates the qualified references in function bodies. Existing triggers stay attached. The migration acquires source-table locks before moving history, caps each lock wait at five seconds, and drops the empty legacy schema with `RESTRICT`. The runner commits the migration and its ledger entry in one transaction.

| App port | Running profile | PostgreSQL address and database | Verified state |
| --- | --- | --- | --- |
| 4174 | administration | 127.0.0.1:35051 / postgres | 004, legacy audit paths |
| 4175 | frontend-parity | 127.0.0.1:41887 / postgres | 004, legacy audit paths |
| 4176 | department-demo | 127.0.0.1:39697 / postgres | 006, current demo |

Process environment, PostgreSQL listener and profile PID file were cross-checked. The local runner additionally validates the exact PostgreSQL data directory and the pre-migration checkpoint. It backs up the database, checks the archive with `pg_restore --list`, and reconciles the data in the locked migration transaction. The backup is in the restricted local profile directory recorded in the transcript. A full restore from this backup was not exercised.

## Evidence

- [Live reconciliation](live-reconciliation.txt) records 368 history rows before and after across 20 tables. `z_departments` stayed at 8 and `z_service_centers` at 9. Sorted content digests matched for all business and history tables. History tables, indexes and sequences kept their OIDs, owners and ACLs. A reconciliation mismatch would roll back the migration before commit.
- [Live verification](live-verification.txt) confirms both older profiles are on 004. Chrome signed in to 4176 and opened both masters. `TEST-DEPARTMENT` remained visible after reload. The original HTML still hashes to `2653117d3b518af4aaeb8ae954b38d4ab0924faa5f7b2e503534772739373127`; frontend source files were unchanged. The live sign-in produced an additional authenticated event in `his.z_staff_sessions`.
- The [initial full run](regressions.txt) passed all 26 tests. After adding the explicit migration rollback case, a [full run](regressions-final.txt) hit one Chrome timeout waiting for the appointment date after Retry Schedule. The [isolated rerun](scheduling-browser-retry.txt) passed. The [confirmation run](regressions-confirmation.txt) passed all 26, including real PostgreSQL writes to both moved histories, authenticated actors and metadata, denied history rewrites, direct SQL attributed to the support principal even when it supplies fake HTTP context, and atomic rollback on a history-writing error. The upgrade test introduces an unexpected object into the old schema, asserts migration 006 and its ledger entry roll back, then retries and compares the exact populated department history.
- `ceo-db` and `lifehis db` use the restricted reader for 4176. The reader can query the two masters and their histories while patient and patient-history access remain denied. The installed owner console and manuals use the new paths. The original local profile registration still appears separately in pgAdmin. The registered **LIFE HIS Department Demo (4176)** uses the reader and its private passfile. The [pgAdmin SQL examples](pgadmin-examples.sql) ran successfully via the identical reader in `ceo-db` ([reader output](read-only-verification.txt)). pgAdmin stores a fixed PostgreSQL port in its registration, so refresh that field if the embedded database receives a new port after restart. The CLI launcher reads the live port from the profile automatically.

From the application directory, reproduce regression and reader checks:

```bash
npm test
./ceo-db -v ON_ERROR_STOP=1 -f docs/evidence/one-schema/pgadmin-examples.sql
python3 "$HOME/LIFE-HIS/tools/db_console.py" --launcher "$PWD/ceo-db" --smoke
```

For the pre-006 local profile, `node scripts/migrate-department-demo-audit.mjs` checks identity. Passing `--apply` creates the backup and performs the verified upgrade. This runner intentionally rejects already-upgraded profiles. Future environments use the ordinary checksum-verified migration runner. Before migrating other profiles, verify their identity, take a backup and identify any external clients that use the old paths.

## Owner briefing

```mermaid
flowchart LR
  A[Admin saves a department] --> B[PostgreSQL transaction]
  B --> C[his.departments stores current row]
  B --> D[his.z_departments stores before and after]
```

In DB Explorer select `his.departments` with **T**, then enter `TEST-DEPARTMENT` using **C** and open **Department audit**. The current record and its audit history live in one schema. *Manglish:* Ippo current record-um history-um `his`-il aanu. Audit fail aayal change-um rollback aavum.

Check yourself: Which table contains the current record? Which table shows who edited it? If the history write fails, can the master update commit?
