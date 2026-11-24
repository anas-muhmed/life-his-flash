# ZoeTicket technical log

## Checkpoint and scope

- Created `milestone/final-stabilization` from Company Super Admin checkpoint `c8f177e`. Ported the labeled five-account credential format from the existing worktree as a tracked-only patch.
- Used a separate preview on loopback port 4181 with a fresh, persistent synthetic cluster. Confirmed readiness on 4177–4180 before and after. Their worktrees, credentials and clusters were outside the test targets.
- Compared the tenant and company migration SQL and the original v14 and v16 files against the starting checkpoint. Managed tenant files 001–011 and the company control migration remain byte-identical.

## Engineering changes

- Added a company-directory read to `/ready`. With an unusable directory connection, liveness remains healthy and readiness returns a status-only 503. Standalone and static two-hospital readiness retain their prior contracts.
- Clarified the separate company-operator sign-in in hospital navigation. Hospital authorization remains controlled by the same role and tenant checks.
- Serialized company screen refreshes and discarded responses from superseded operator sessions. Error handling tolerates a drawer that closed while an operation was pending.
- Serialized migration test snapshots on one PostgreSQL client to remove the overlapping-client query warning.
- Extended the third-hospital browser test through calling the newly registered token and finding its actor in the hospital Audit Log. Direct API checks verify the patient registration event's identifier, actor and redacted snapshots.

## Reproduction and evidence

The run used Ubuntu 26.04.1 x86_64, four logical CPUs, Node 24.22.1, Chrome 156.0.8078.47, embedded PostgreSQL 18.6 and PostgreSQL 18 client utilities. In this worktree, run `npm ci --no-audit --no-fund`, then use the following command.

```bash
pg_tools="$(realpath ../work/ceo-db-query/client/usr/lib)"
mkdir -p /tmp/lifehis-final-stabilization-company /tmp/lifehis-final-stabilization-parity
HIS_COMPANY_EVIDENCE_DIR=/tmp/lifehis-final-stabilization-company \
HIS_BATCH1_EVIDENCE_DIR=/tmp/lifehis-final-stabilization-parity \
HIS_PG_BIN="$pg_tools/postgresql/18/bin" \
LD_LIBRARY_PATH="$pg_tools/x86_64-linux-gnu" npm test
```

The enabled evidence options run the v16 comparisons and customer restore rehearsal in addition to the regular suite. Test writes use disposable databases. The failed activation test disables the initial administrator only inside its disposable test cluster, then verifies safe retry after correction.

The first full run ended with exit 143 before the suite summary. The replacement run used fresh disposable clusters and new paths for its browser evidence. It exited 0 with 49 passed, zero failed, zero skipped and zero cancelled. Node reported 316640.625137 ms for the suite.

The [verification transcript](verification.txt) records the observed suite results. The [review matrix](README.md) records accepted scope, unresolved business decisions and production gates.
