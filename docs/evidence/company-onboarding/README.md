# Company Super Admin onboarding

This page records the original onboarding checkpoint on port 4180. For the final isolated review on port 4181, use the [stabilization handoff](../final-stabilization/README.md).

The isolated worktree starts from the accepted SaaS baseline `6bc2e4e`. Port 4180 uses its own persistent, synthetic PostgreSQL cluster. The two preloaded hospitals use the existing SaaS fixtures. New customers get one facility, the configured Administrator and OP Reception accounts, and synthetic OP master data. They start with zero patient records.

## v16 and scope

The unchanged v16 HTML has SHA-256 `6454e592e11398366f5b0db5d46834cd8745974042727542e2db4b2f8c9da4a2`. The build extracts the Super Admin header and tabs, sidebar, status badges, buttons and 700 px right-hand drawer from the reference. It connects the client list, search and status filters, onboarding drawer, status actions and Activity Log to PostgreSQL. [Client list comparison](company-list.jpg) · [Drawer comparison](new-client-drawer.jpg)

The company operator has a separate sign-in and a company-only sidebar. The prototype's client and initial-site fields are retained. A new client starts inactive, and the contact email configures the initial administrator. The operator enters staff passwords in the drawer. The live directory uses hospital-level rows; multi-branch controls, licensing, capacity, recurring revenue, payments, reset and export are pending. The corresponding visible controls are disabled or marked pending.

## What runs on the server

```mermaid
flowchart LR
  O[Company operator] --> API[Company login and API]
  API --> D[(Durable customer directory)]
  D --> W[Private provisioning worker]
  W --> T[(Customer PostgreSQL database)]
  W --> D
  D -->|Active customers only| R[Existing hospital router]
  R --> T
```

1. The authorized company API reserves a unique hospital name, code and staff emails. It stores password hashes, sets the state to **Queued**, and records the operator in Activity Log.
2. The private worker reserves tenant-specific roles and a database, applies and checks migrations **001–011**, validates audit coverage and restricted runtime privileges, and initializes the hospital. The result is **Ready for activation**. Staff sign-in remains locked.
3. The operator confirms activation. The worker rechecks the database, both initial staff identities and their assigned roles, then publishes **Active** in the directory. The existing tenant router can now resolve the new staff accounts without restarting Fastify.
4. A failure records a safe message and a dated event. Retry reuses the same request, database identity and initialized data. The worker uses a PostgreSQL advisory lock and persists in-flight state so a restarted worker can take over an interrupted operation. [Failed status](connected-failed.jpg) · [Activity Log](connected-activity.jpg)

The company ledger is a separate checksummed migration in `db/company/001_onboarding.sql`. The tenant migration SQL is unchanged. The web process can queue work and read active routing records. Its SQL grants prevent it from setting a customer Active or editing history. Bootstrap credentials stay with the private worker. The operator session is separate from the hospital staff session, and no provisioning secrets appear in browser responses.

## Reproduce

1. Open [Company Super Admin](http://127.0.0.1:4180/superadmin). Use `operator@company.test` and the password in the local `company-test-credentials` file. It lists the company operator and the Administration and OP Reception logins for Hospitals A and B, with the purpose next to each username.
2. Choose **Clients & Licensing → Add Client / Branch**. Enter a synthetic hospital and site, use two unique `.test` emails, and choose staff passwords of at least 12 characters.
3. Wait for **Ready for activation**. Try the new staff login before activation. It should fail. Select **Activate hospital → Confirm activation**. Check Activity Log.
4. In a separate browser profile, sign in as the new administrator at [Administration](http://127.0.0.1:4180/#admin) and create a Service Center. Sign in as the new receptionist at [OP Management](http://127.0.0.1:4180/#op), register a synthetic patient and confirm the brand on the token slip. [Verified Cedar token](onboarded-hospital-token.jpg)
5. For a stopped preview, run `npm run company:preview` from this worktree. The private preview directory holds the synthetic cluster and the initial login file is outside Git.

The automated trial uses a private one-time fault immediately after database validation. It verifies lockout, duplicate rejection, retry with no duplicate history, explicit activation, A/B isolation, and persistence after restarting Fastify and PostgreSQL. It also tests staff and operator authentication boundaries and direct SQL privilege denial. Earlier harness runs exposed a timeout under machine load and an attempt to read a browser response after navigation. The final harness retains browser form submission for the company operator and uses the real hospital sign-in API to establish the separate Chrome staff sessions.

The full regression suite exited 0 with **48 passed, 0 failed, 0 skipped** before the final initial-staff activation guard. The final focused rerun with that guard exited 0 with **6 passed, 0 failed, 0 skipped**. It also proved that a disabled initial administrator blocks activation and that the operator can safely retry after correction. The two-hospital regression exercised its logical backup and restore. [Full regression transcript](regression.txt) · [Final focused transcript](final-focused.txt)

Review command from this worktree:

```bash
pg_tools="$(realpath ../work/ceo-db-query/client/usr/lib)"
mkdir -p /tmp/lifehis-company-evidence /tmp/lifehis-company-admin-parity
HIS_COMPANY_EVIDENCE_DIR=/tmp/lifehis-company-evidence \
HIS_BATCH1_EVIDENCE_DIR=/tmp/lifehis-company-admin-parity \
HIS_PG_BIN="$pg_tools/postgresql/18/bin" \
LD_LIBRARY_PATH="$pg_tools/x86_64-linux-gnu" npm test
```

*Company operator hospital create cheyyum. Hospital staff-inu login kittunnathu validationum activationum kazhinjittu mathram.*

1. Why does a validated database still appear inactive until an operator confirms?
2. How does retry preserve the initial staff accounts and audit history?
3. Which account can read a patient's record, and which account can activate a hospital?

## Acceptance boundary

Independent review is pending. The local worker uses a synthetic bootstrap principal, and the platform and hospital databases share one PostgreSQL cluster. Production requires a deployment-grade secret store and TLS, a narrowed worker role, operator identity lifecycle management, and recovery procedures for both the directory and tenant databases. Real hospital data and commercial controls remain outside this preview.
