# Finance Accounts review

Based on `0a77270` in the isolated `milestone/finance-accounts` worktree. The Accounts design reference is [LIFE-HIS-Flash (18).html](../../../reference/LIFE-HIS-Flash%20%2818%29.html), SHA-256 `281e70aed991e52c4e318e858ac83a4dfec92e22750ef3a22b4691252dd7c082`. Administration and Super Admin continue to use their existing connected screens. The Accounts work adds a Finance navigation entry and does not import the new prototype's sample records or browser-storage code.

## Review in Chrome

Open [Finance → Accounts](http://127.0.0.1:4183/#accounts) and sign in as `it-admin` for Hospital A. The local, Git-ignored `finance-test-credentials` file contains the synthetic password. `it-admin-b` opens Hospital B's chart. The launcher creates separate PostgreSQL data under `.finance-preview` and gives the **two synthetic fixture IT Admin profiles** review permissions. The application defaults new permissions to denied for regular accounts.

```bash
npm ci
npm run finance:preview
```

1. In **Group Master**, expand **Asset**. Hospital A has two synthetic examples, **Current Assets** and its child **Cash Holdings**. Create another subgroup with a unique code and select **Under** using the searchable picker.
2. In **Ledger Master**, use **+** beside **Account Type** to add a type. Create one ledger directly under a root or under your new group. Use **Additional info** for an optional address.
3. Expand the tree. A group name is bold and the row says **Group**. Ledger names use regular weight and their type appears at the right. **Add ledger** on a group is an action. Refresh and look up the saved code. Sign in as `it-admin-b` in a private window to see the other chart.
4. Try to make the group inactive while it contains an active subgroup or ledger. PostgreSQL rejects the change. The edit screen shows the existing parent as read-only.

[Reference at 1649×929](reference-ledger-1649.png) · [Group Master at 1649×929](group-master-1649.png) · [Ledger Master at 1649×929](ledger-master-1649.png) · [Ledger Master at 1024×768](ledger-master-1024.png)

## How it works

```mermaid
flowchart LR
  UI["Finance → Accounts"] --> API["Fastify verifies staff session and Finance permission"]
  API --> Router["Bound hospital database connection"]
  Router --> TX["PostgreSQL transaction"]
  TX --> Groups["Account groups link to a parent group"]
  TX --> Ledgers["Each ledger links to one group and one type"]
  TX --> Audit["Protected z_ history commits with the changed record"]
```

| Migration | Changes |
|---|---|
| `012_account_groups.sql` | Installs the hospital chart, four protected roots, duplicate constraints, and parent safeguards. |
| `013_account_ledgers.sql` | Installs account types and ledgers with required references. The existing managed migration runner adds mandatory metadata and history for all three tables. |

The chart is hospital-wide inside each separate database. Finance actions are registered in the existing Role Master. History records the authenticated actor and their facility, even though the chart belongs to the whole hospital. The ledger workspace reads the three collections in one PostgreSQL statement. The browser builds and traverses the tree iteratively. Code ordering is deterministic and there is no required sort-order field.

Creating a group requires an existing parent. The database keeps a group's parent fixed after creation, which prevents cycles. Existing ledger rows can be reassigned to an eligible group. Foreign keys protect the active-parent relationship even when staff requests race. Revision checks prevent stale edits. A duplicate type name reselects the existing type and produces no extra INSERT history.

The Administration Audit Log retains its existing approved projections. Finance history is recorded in `his.z_account_groups`, `his.z_account_types` and `his.z_ledgers` and verified in PostgreSQL. Parent changes, Finance audit-feed display, tax and bank identifiers, Main Ledger rules, report sort, and exports remain pending. This milestone contains account masters only.

## Verification

```bash
npm run build
node --test tests/finance-accounts.test.mjs

pg_tools="$(realpath ../work/ceo-db-query/client/usr/lib)"
proof="$(mktemp -d)"
mkdir -p "$proof/admin" "$proof/company"
HIS_BATCH1_EVIDENCE_DIR="$proof/admin" \
HIS_COMPANY_EVIDENCE_DIR="$proof/company" \
HIS_PG_BIN="$pg_tools/postgresql/18/bin" \
LD_LIBRARY_PATH="$pg_tools/x86_64-linux-gnu" npm test
```

The Finance suite exercises migrations, metadata, audit rollback, facility-attributed edits, role grants and revocation, cross-hospital denial, duplicate races, a 75-level nested path, active-parent concurrency, authorized and read-only Chrome sessions, and single-database compatibility. The complete regression exited 0 with **58 passed, 0 failed, 0 skipped** in 294.63 seconds on Node 24.22.1, Chrome 156.0.8078.47 and PostgreSQL 18.6. The disposable restore matched 27 history tables, 10 business tables, the customer marker and 13 migration checksums. [Test transcript](verification.txt). Initial regression runs exposed test-only migration filenames that sorted before the new installed migrations. The temporary filenames were moved after the numbered migrations. Applied migration files and their checksums were preserved.

Manual Chrome verification used 1649×929, 1024×768 and 768×768. The connected interface stays in two columns at 1024 and stacks at 768 without horizontal overflow. In the isolated preview after restart, PostgreSQL showed Hospital A with four roots, two custom groups, one account type, two ledgers and two ledger INSERT events. Hospital B had four roots and no custom account records. Port 4182 still used migrations 001–011 across all three existing hospital databases. One manual SIGTERM of the inherited local launcher exited with a PostgreSQL disconnect error. The restart recovered the same Finance records and the final preview was left running.

Example read-only SQL for the Finance review database:

```sql
SELECT g.code, g.name, p.name AS parent
FROM his.account_groups AS g
LEFT JOIN his.account_groups AS p ON p.id = g.parent_id
ORDER BY g.code;

SELECT operation, actor_name, occurred_at, prior->>'name' AS old_name, after->>'name' AS new_name
FROM his.z_ledgers
WHERE after->>'code' = 'DEMO-COUNTER'
ORDER BY event_id;
```

## Owner check

- Can a ledger sit under **Asset** itself? Yes, or it can sit under any eligible nested group.
- Why is a group with an active ledger blocked from deactivation? The ledger would still be active under an inactive group.
- Where does the history live? In the hospital's own PostgreSQL database, beside the Finance tables in `his`.

Manglish-il, **Under** select cheyyumbol aa group evide varanam ennu parayunnathaanu. Ledger create cheyyumbol existing group select cheyyam. Save cheythaal record-um audit history-um database-il orumichu commit aavum.
