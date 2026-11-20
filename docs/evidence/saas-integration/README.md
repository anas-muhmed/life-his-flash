# Controlled two-hospital SaaS integration

The integration branch joins the tested Administration and OP baseline `58d6684` with `94180e9`, which contains the database-per-hospital pilot at `f41ff60`. It uses the existing Fastify routes, v16 Administration renderer, OP browser app and PostgreSQL repositories. The isolated review uses synthetic fixtures.

```mermaid
flowchart LR
    A[Hospital A staff] --> API[Shared Fastify app]
    B[Hospital B staff] --> API
    API --> Auth[Signed session and verified staff membership]
    Auth --> Route[Trusted directory and verified database lease]
    Route --> ADB[(Hospital A database)]
    Route --> BDB[(Hospital B database)]
```

The login directory narrows where Fastify can check the password. The browser receives a session signed for that hospital. Every database checkout verifies the database name, SQL login, effective role and protected customer marker. Facility permissions still decide what the authenticated staff member can do inside that database. The two databases share a PostgreSQL server. *App onnu, pakshe oro hospitalinum swantham database aanu.*

## What reviewers can exercise

| Area | Implementation and verification |
| --- | --- |
| Administration | The two hospitals use the same Admin interface. The same Service Center code can exist separately in both hospitals, with different names and locations. Chrome edits and reloads both, then verifies each hospital's readable location audit event. |
| OP | Each browser registers a synthetic patient, opens the consultant queue and prints the actual token-slip page. Two staff in different hospitals book the same slot time for fixtures with overlapping patient identifiers. Check-in replay keeps the same token. Queue actions reach the local patient and appointment, and a separate cancellation releases a local slot. |
| Branding and sessions | The Admin header, OP header and token slip use the signed-in facility's settings. Chrome PDF text contains the expected hospital, patient and token. Clearing a session in an OP tab also discards the previous Administration tab's data. |
| Authorization | Wrong passwords, disabled customers, forged bindings, stale tabs, wrong valid pools and marker mismatch are rejected. An unavailable customer returns 503 while the other customer's database remains usable. API probes verify that patient, appointment and token IDs from the other customer are inaccessible. PostgreSQL denies cross-database CONNECT and protected history or marker writes. |
| Connection management | The test config listed 50 customers with two provisioned. Zero runtime backends before sign-in. After 40 interleaved reads, PostgreSQL reported four backends across the two customer databases. Saturation, reuse, idle retirement and shutdown drain were tested. The review uses at most two pools of two connections per Fastify process. Default library limits are eight pools of two. |

## Migration and recovery evidence

- New databases apply checksummed migrations **001–011**, with 010 before 011. The SQL in both files matches the original pilot and closure commits byte for byte. Migration 010 adds managed audit defaults and the approved exemption ledger. Migration 011 extends the existing Admin Audit Log view. Existing history stays in `his.z_*`.
- The separate upgrade test recreated the exact closure ledger through 011 with 010 absent. The runner checked all applied file checksums before work, reconciled only the pinned 010/011 pair and preserved existing ledger timestamps, history and the audit-view output. A changed 011 checksum and an unrelated retroactive migration both failed before application. Further runs performed no additional migration writes.
- A future disposable managed migration applied as Hospital A's separate migration owner created its audit table before its first insert. A rerun left the history unchanged and Hospital B's schema and ledger stayed on 011. The generic audit regression covers approved history exemptions, metadata stamping, rollback and role restrictions.
- A clean reprovision check validates the ledger, audit coverage and runtime grants. The marker is set ready only after the new customer's runtime privileges validate. A partial provisioning state fails explicitly. A repeated request verifies a ready customer without reseeding it.
- A PostgreSQL logical backup of Hospital A was restored into a new database. The test compared row counts and digests for all 24 history tables and seven core business tables, along with the customer marker and 11 migration checksums. It compared Hospital B before and after and confirmed that both runtime logins lacked CONNECT to the restore destination.
- The protected preview databases were identified by data directory and checked with read-only transactions. Port 4177 remained on 001–009 and 4178 on 001–009 plus 011. Both returned ready. They use their original worktrees.

## Preview and reproduction

Open [Administration](http://127.0.0.1:4179/#admin) or [OP Management](http://127.0.0.1:4179/#op). Use a separate browser profile or private session for each hospital.

| Hospital | Administration | OP Reception |
| --- | --- | --- |
| A | `it.admin@a.pilot.test` | `reception.one@a.pilot.test` |
| B | `it.admin@b.pilot.test` | `reception.one@b.pilot.test` |

Open `test-credentials` at the root of the integration worktree for the current tester usernames and passwords. The launcher refreshes this local, Git-ignored file after a successful start. It creates two disposable databases in a private temporary directory and sends runtime routes, login memberships and the signing key to the Fastify child. A new run generates new staff passwords. [Both hospitals' live Department Master screens](two-hospital-review.jpg).

```bash
npm ci --no-audit --no-fund
npm run saas:preview
```

Use the PostgreSQL 18 client utilities already on this workstation for the restore test.

```bash
pg_tools="$(realpath ../work/ceo-db-query/client/usr/lib)"
mkdir -p /tmp/lifehis-saas-admin-parity /tmp/lifehis-saas-op-evidence
HIS_BATCH1_EVIDENCE_DIR=/tmp/lifehis-saas-admin-parity \
HIS_BROWSER_EVIDENCE=/tmp/lifehis-saas-op-evidence \
HIS_PG_BIN="$pg_tools/postgresql/18/bin" \
LD_LIBRARY_PATH="$pg_tools/x86_64-linux-gnu" npm test
```

Final `npm test` exited **0**, with **42 passed, 0 failed, 0 skipped** in 282.19 s. The restore archive in that run was 312,591 bytes. [Test transcript](verification.txt). Verification used Node 24.22.1, Chrome 156.0.8078.47, PostgreSQL 18.6, `max_connections=40` and `shared_buffers=128MB` in the disposable SaaS cluster. The v16 source comparison ran at 1649×929 and 1024×768. An initial full run timed out on an extra browser sign-in. The two-tab regression now reuses the existing admin session via an explicit Playwright browser context and asserts the HTTP sign-in and sign-out outcomes. The app's rate limit was preserved.

Try searching for `LH-00-91000` in each hospital. Both have that number and return different synthetic patients. Open **Print token** after a synthetic registration to see which hospital appears on the slip. Under **Administration**, create the same Service Center code with a different name in each hospital and verify the name and audit event after reload.

1. Why can Hospital A and Hospital B use the same UHID safely?
2. What happens if the app is given a valid Hospital B connection for Hospital A?
3. What does a successful single-hospital restore show about a failure of the shared PostgreSQL server?

## Acceptance boundary

Suitable as the synthetic base for minimal Company Super Admin onboarding after reviewer acceptance. That milestone needs a durable tenant directory, separate company authorization and a private worker that publishes a customer route only after database validation. Production also needs secrets and session key rotation, HTTPS, recovery objectives with tested operational procedures, off-host backups, and a connection budget across application processes. One shared PostgreSQL server remains a shared failure domain. Router readiness reports the app's ability to accept requests and customer availability is checked on demand. Current login routing assumes each email maps to one hospital. The capacity test checks isolation and connection counts under its local workload.
