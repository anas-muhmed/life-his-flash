# LIFE HIS final stabilization and reviewer handoff

**Status** Codex-tested synthetic review build. Independent acceptance is pending.

The branch starts from `c8f177e` and carries forward the five labeled tester logins. The new preview runs at [Company Super Admin](http://127.0.0.1:4181/superadmin), [Administration](http://127.0.0.1:4181/#admin), and [OP Management](http://127.0.0.1:4181/#op). Its PostgreSQL cluster lives separately in the worktree's private `.company-preview` directory. The approved 4177–4180 previews retain their own builds and databases.

The complete `npm test` run after the initial-staff validation change passed **49 tests, with zero failed, skipped or cancelled**, and exited 0. It covered the isolated PostgreSQL, API and Chrome scenarios with both v16 comparison options and the logical recovery check enabled. [Test transcript](verification.txt)

Read-only checks on the running review cluster confirmed the company migration ledger, checksums for tenant migrations 001–011 and 24 protected `his.z_*` history tables in each seeded hospital database. All five reviewer accounts signed in using their respective login pages. Requests for the credential and secrets files returned HTTP 404.

The disposable recovery test matched Hospital A's 24 history tables, seven checked business tables, database identity marker and 11 migration checksums after restoring to a separate database. Hospital B's snapshot stayed unchanged. The migration tests also covered adding 010 to the `58d6684` ledger with 011 already installed.

## Status matrix

| Area | Completed and Codex-tested | Accepted milestone scope and remaining decisions | Independent reviewer verification |
| --- | --- | --- | --- |
| Company Super Admin | Separate operator login, durable client directory, onboarding drawer, private worker, duplicate protection, failure and retry, explicit activation, Activity Log, initial accounts. | One initial facility per new synthetic hospital. Capacity, commercial licensing, payments, export, reset, and branch expansion stay pending. Decide operator lifecycle, customer ownership and suspension policy, and approved support procedures. | Onboard a third synthetic hospital. Confirm lockout before activation, scoped staff access after activation, and the company activity entries. |
| Administration | Service Center and Department masters, Visit Type and Follow-up configuration, SOAP templates, OPD Scheduling, Role and Employee Mapping, Hospital Settings, and scoped Audit Log. | Facility scope and existing dependency guards apply. Store catalog/mapping, enterprise-wide masters, and automatic follow-up eligibility need approved contracts. Full HR, Finance, and Inventory remain outside this cycle. | Create or edit a master and reload. Confirm the dependency guard and readable change history. Verify a role change within one facility. |
| OP | New and existing patient lookup, walk-in registration, booking and cancellation, idempotent check-in, consultant queue and token printing. | The reception handoff ends at the committed visit and token. Confirm live roster rules, repeat visits, grace windows and no-shows. Doctor Workbench and financial posting remain outside this cycle. | Register a synthetic patient, open the token queue, call the token, reload, and check that the status persists. Verify a separate appointment and check-in using an existing patient. |
| SaaS routing and recovery | One app routes active customers to separate databases. Signed sessions, verified database identity, runtime grants and bounded pools enforce isolation. A disposable Hospital A logical restore was rehearsed. | One shared PostgreSQL cluster is a shared failure domain. The demo uses local credentials and per-process pool limits. Agreement on production topology and recovery objectives is pending. | Compare the same fixture UHID in A and B from separate browser profiles. Confirm that the new hospital has its own masters, queue, patient records and brand. |
| PostgreSQL and audit | Checksummed tenant migrations 001–011, separate company ledger, transactional history and managed-migration audit defaults. Existing audit history and redacted views were verified. | Audit history is append-only for runtime roles. Retention deletion, legal retention windows, and legacy import/mapping need approval. | Review the company and hospital audit logs with the relevant roles. Confirm visible actor and action and check that OP snapshots stay redacted. |

Accepted scope in this table records the boundaries authorized for this development cycle. It does not represent independent sign-off for the final build.

## Five-minute reviewer walkthrough

1. Open **Company Super Admin** with `operator@company.test`. Get the password and the other four labeled logins from `company-test-credentials` in the review worktree.
2. Choose **Clients & Licensing → Add Client / Branch**. Enter a unique synthetic hospital and code, two unique `.test` emails, and two passwords of at least 12 characters. Try the new staff login while the hospital is inactive. After **Ready for activation**, select **Activate hospital → Confirm activation** and check Activity Log.
3. In a separate browser profile, sign in as the new hospital's IT Admin. Create a Service Center and reload. Sign in as that hospital's OP Reception account in another profile, register a synthetic patient, use **View in token queue**, call the token, and confirm the hospital name on its slip.
4. Return to the IT Admin's **Audit Log**. Look for the master creation and the reception user's patient-registration event. Check Hospital A or B in a separate profile to confirm the new record is isolated. The automated tests cover deliberately injected provisioning failures and rollback.

The Chrome capture compares the company list and onboarding drawer to the untouched v16 reference. The connected sidebar is company-only, and the connected drawer adds two initial staff passwords. The Cedar walkthrough captures the called token and its registration audit event. [v16 comparison](company-v16-comparison.jpg) · [Cedar Chrome walkthrough](cedar-review-journey.jpg)

Start a stopped review preview with `npm run company:preview` from this worktree. It uses loopback port 4181. The local credential file is mode 0600, stays out of Git, and preserves the role labels when regenerated.

```mermaid
flowchart LR
    Operator[Company operator] --> Directory[(Company directory and Activity Log)]
    Directory --> Worker[Private validation and provisioning worker]
    Worker --> Hospital[(Customer PostgreSQL database)]
    Directory -->|Active| Staff[Hospital IT Admin and Reception]
    Staff --> Hospital
    Hospital --> Evidence[Scoped registration, queue and audit]
```

Why does the hospital stay inactive after provisioning? Which login can call the token? Which log shows who confirmed activation?

## Production gates

- Narrow the worker's bootstrap privileges and deploy managed secrets, rotation, TLS, and company operator lifecycle controls. Confirm the production network and access model before using real data.
- Agree on connection capacity across app processes, monitoring, worker recovery and support ownership. Company readiness checks the directory. Worker progress and tenant health require separate monitoring.
- Confirm backup schedules, restore and failover procedures for the company directory and customer databases, retention policy and privacy requirements. This evidence covers a local synthetic logical restore.
- Obtain independent reviewer acceptance and an explicit release decision. Finance, full HR, Inventory, Doctor Workbench and advanced subscriptions remain deferred.

[PR progress update](PR_UPDATE.md) · [ZoeTicket technical log](ZOETICKET_LOG.md)
