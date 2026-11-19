# Automatic audit history for new tables

**Verified on disposable PostgreSQL.** Migration 010 adds the exemption registry and a helper that installs metadata without history. Starting with 011, the LIFE HIS migration runner installs audit infrastructure immediately after each ordinary new business table in `his`, before running the next SQL statement. The table, audit setup, exception record if present, and migration ledger entry commit together.

```mermaid
flowchart LR
    M[Normal SQL migration] --> C[Create business table]
    C --> E{Reviewed exemption in this file?}
    E -- No --> A[Add metadata and z_ history]
    E -- Yes --> S[Add metadata only]
    A --> N[Run remaining statements and commit]
    S --> N
```

## What a developer writes

Default behavior. The migration runner creates `his.z_example_departments`. The insert in the same file is captured.

```sql
CREATE TABLE his.example_departments (id integer PRIMARY KEY, name text);
INSERT INTO his.example_departments (id, name) VALUES (1, 'Radiology Demo');
```

Deliberate opt-out. Put one declaration per exempt table in the **opening comments of the same file**. Replace the example approval reference with the actual reviewed reference.

```sql
-- audit-exempt: his.import_staging | HIS-123 | Rows are rebuilt and discarded after import.
CREATE TABLE his.import_staging (line_no integer, value text);
```

The review checks the reason and approval. The runner validates the declaration format and verifies that it names a new table in that migration. It records the file name, reference and reason in `public.his_audit_exemptions`. Exempt tables keep all eight mandatory creator and updater fields, plus the standard stable identity and timestamp fields. The checker reports `exempt` and checks the metadata trigger. A normal runtime role cannot modify the exemption registry.

## What gets enforced

- Use the regular migration runner. Pasting `CREATE TABLE` into psql bypasses the runner, and the audit checker then flags the missing setup. The manual `audit-table` checker and repair tool are still available.
- Use a standalone `CREATE TABLE` for a new `his` business table. The runner defaults its search path to `his,public`. A normal audited table needs a primary key, a supported name and a supported table type. `CREATE TABLE AS` and dynamic creation fail the migration if they introduce a `his` table. Use `CREATE TABLE` followed by `INSERT … SELECT` for initial data.
- Exemptions apply to new tables only. Requests naming an existing audited table fail and preserve the history it already has. Renaming or replacing an existing exempt table requires an explicit change to its registered policy in a reviewed migration.
- The migration runner verifies all ordinary `his` business tables before committing a managed migration. Existing special-purpose event tables retain their existing handling. Scratch tables outside `his` are outside the automatic business-table check. Review new tables with sensitive columns before accepting the standard audit snapshot.
- No PostgreSQL event trigger or superuser-only automation was added. The runner uses the PostgreSQL-compatible parser to handle complete statements, including semicolons inside strings or comments and UTF-8. Migration 001–009 checksums stayed unchanged. Retention is unchanged and no automatic deletion was enabled. [Parser source](https://github.com/constructive-io/libpg-query-node)

## Test it

From the pilot worktree, run:

```bash
npm run build:api
node --test tests/audit-defaults.test.mjs
```

The test builds disposable migrations containing both examples and checks that the first data write is captured, reruns do not duplicate history, and exempt rows still receive metadata. It also verifies rollback for missing keys, table creation with inlined data, invalid or misplaced exemption targets, failed writes, disabled history triggers, and attempted transaction control. The full test suite repeats the separate customer provisioning and synthetic restore. An additional disposable 011 migration captured the first write and kept exemption metadata while running as a non-superuser migration owner. [Owner-role check](migration-owner.txt) · [Full test transcript](test-run.txt)

The full local run exited 0 with 40 passed, zero failed and zero skipped. Both the opt-in Chrome reference comparison and PostgreSQL restore were enabled.

```bash
pg_tools="$(realpath ../work/ceo-db-query/client/usr/lib)"
comparison_dir="$(mktemp -d /tmp/lifehis-audit-defaults-comparison.XXXXXX)"
HIS_BATCH1_EVIDENCE_DIR="$comparison_dir" \
HIS_PG_BIN="$pg_tools/postgresql/18/bin" \
LD_LIBRARY_PATH="$pg_tools/x86_64-linux-gnu" \
npm test
```

**Manglish:** *Normal migration run cheythaal table-um change diary-um orumichu ready aavum. Diary venda engil, athe file-inte mukalil approval-um reason-um ezhuthanam.*

Check yourself: Where does the exception go? Which change is captured first? What happens to both tables when the migration fails?
