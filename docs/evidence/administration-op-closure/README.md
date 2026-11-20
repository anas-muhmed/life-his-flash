# Administration and OP closure

**Review branch** `milestone/administration-op-closure` in the `milestone-closure` worktree. The original `main` was at `26c5691` with active preview follow-up edits. Those tracked edits were carried into `cc82719` in the isolated worktree as the implementation baseline. Commit references for the separate SaaS and automatic-audit pilots are `f41ff60` and `94180e9`.

**References** v16 `LIFE-HIS-Flash (12).html`, 816,731 bytes, SHA-256 `6454e592e11398366f5b0db5d46834cd8745974042727542e2db4b2f8c9da4a2`. The historical v14 SHA-256 is `2653117d3b518af4aaeb8ae954b38d4ab0924faa5f7b2e503534772739373127`.

## Workflow and status

| Area | Evidence and current boundary |
| --- | --- |
| Service Center and Department | Existing v16 create, edit, filters and status controls. Scoped relationships, stale edits, dependencies, authenticated metadata and atomic history are covered. In-use Service Center deactivation remains guarded. Store mapping and enterprise-wide ownership require the approved catalog and scope decisions. |
| Visit Type and Follow-up Duration | Existing database-backed configuration. Tests exercise built-in constraints, custom visit definitions, allowed days and stale revisions. Current OP transaction labels remain unchanged. Eligibility and tariff integration depend on approved rules. |
| SOAP | Existing template configuration, including defaults and consultant/department validation. Clinical application to a consultation remains a separate workflow. |
| OPD Scheduling | Weekly configuration and dated roster/leave reflect the established booking safeguards. A leave update with an existing booking is rejected. |
| Role Master and employee mapping | Existing staff identities, scoped grants and revocation, default-denied registered features and protected audit activity. Full Employee/HR is delegated. |
| Hospital Settings and Audit Log | Existing settings and audit feed. OP now uses the signed-in facility's display name from Hospital Settings after refresh. Clearer event labels preserve the four-column v16 Audit Log. Search filters the loaded page set. Patient snapshots remain protected. |
| OP Registration and search | Existing new-patient registration writes patient, encounter, visit and token atomically. Search by name prefix, exact UHID or mobile. The checked patient can now be carried to appointment booking through the patient dialog. |
| Appointments and check-in | Existing booking/cancellation and check-in. Booking contention is checked in two Chrome staff sessions. Check-in retries reuse the original encounter, visit and token. Editing the appointment search clears the previous patient and disables booking until a selection is made. |
| Token Queue | Registration and appointment check-in confirmations both link to the selected consultant's queue. Call, call next, skip and done use existing server guards. The resulting visit and token are the handoff to the future Doctor Workbench. |
| Delegated and deferred | Finance Group/Tariff, full HR, Inventory transactions, standalone prototype Walk-In billing and Doctor Workbench remain outside this closure. The IT Admin reads assigned-facility OP data. Reception retains the existing write permissions. Company Super Admin remains denied to hospital staff. |

## Engineering changes

- `web/http.js` generates a cryptographically random version 4 UUID using Web Crypto's `getRandomValues`. Chrome lacks `randomUUID` on plain HTTP LAN pages. Both registration and appointment booking keep the existing PostgreSQL retry-key contracts.
- `web/app.js`, `web/scheduling.js`, `web/registration.js` and `web/shell.js` link the persisted stages, guard stale patient selections, guide roster updates to Administration and keep OP read-only affordances clear. The API remains the authorization boundary.
- `server/repositories/identity.ts`, `server/domain.ts` and `server/contracts.ts` expose the configured hospital display label separately from the facility label, keyed to the staff session's facility. OP headings and token slips use it. The fallback is the current facility name.
- `db/migrations/011_admin_master_audit_details.sql` replaces the existing audit projection view. It adds allowlisted Service Center location/type and Department type/change indicators to existing history events. Historical rows, schema privileges, triggers, audit-table definitions, and the earlier migration files are preserved. The Department projection exposes a mapping-change flag and keeps its mapping UUID and HOD details out of the browser feed. No automatic-audit pilot migration was used.

## Verification and reproduction

From the isolated review worktree, after installing the lockfile dependencies:

```bash
mkdir -p /tmp/lifehis-closure-parity /tmp/lifehis-closure-op-browser /tmp/lifehis-closure-scheduling
HIS_BATCH1_EVIDENCE_DIR=/tmp/lifehis-closure-parity \
HIS_BROWSER_EVIDENCE=/tmp/lifehis-closure-op-browser \
HIS_SCHEDULING_SCREENSHOTS=/tmp/lifehis-closure-scheduling npm test
```

The tests build TypeScript and Vite, start loopback Fastify and disposable PostgreSQL 18.6 clusters, and use synthetic staff and patient data. Node.js 24.22.1 and Chrome 156.0.8078.47 were used. LAN-style HTTP browser checks use a test hostname routed to loopback inside Chrome. An early harness run routed Playwright's separate request client through that hostname and failed DNS resolution. The harness now keeps direct API probes on loopback and exercises plain HTTP through the real browser.

The focused baseline passed 3 tests. Final `npm test` exited 0 with **31 passed, 0 failed, 0 skipped**. Node's test runner reported 235.34 s. [Test transcript](verification.txt). The booking race yielded HTTP 201 and 409. Concurrent check-ins yielded one initial check-in and one replay with the same token. The suite also verified lost-response registration replay, cross-facility denial, IT Admin write denial, audit rollback, the preserved mobile index, and the saved registration and token after a Fastify restart. It exercised Administration persistence after reload and independent sessions. No production load or performance comparisons were run. The Department test emitted single local samples of 12.54 ms for list (4 SQL calls), 43.03 ms for create (6), 30.92 ms for edit (7) and 30.43 ms for deactivation (6).

The original and connected Chrome screens were inspected at [1649×929](comparison-1649.jpg) and [1024×768](comparison-1024.jpg). The grouped Administration layout, master controls and four Audit Log columns match structurally. Remaining differences include scoped labels, real fixture counts, pending store placeholders and event tags. [OP comparison](comparison-op.jpg) shows the existing connected shell's responsive stacking of registration fields at 1024×768, authorization/status labels, and the preserved desktop form structure. Visual checks cover these screens and viewports.

The LAN preview on port 4177 was checked through `/ready` and PostgreSQL inspection used an explicit read-only transaction. The verified `batch1-dev` profile uses migrations 001–009, with 27 business/support tables and 24 history tables in `his`. At inspection it contained 14 Service Center and 10 Department history rows. No migration or test mutation ran against that database. The standalone review profile has its own cluster and includes 011.

## Owner or tester walkthrough

Open the local review at [Administration](http://127.0.0.1:4178/#admin) or [OP Management](http://127.0.0.1:4178/#op). The local launcher prints the path to the generated review profile credentials file. Use the matching synthetic account from its `staff` section. For a stopped review instance, run the following command from the milestone worktree.

```bash
HIS_LOCAL_PROFILE=milestone-review PORT=4178 npm run local
```

1. Sign in as `it.admin@lifehis.test`. Create a synthetic Service Center with a unique code and map a new Department to it. Reload, edit the center's location and find the old and new location in **Audit Log**. Try deactivating the in-use center and confirm the guard.
2. Open **Role Master** and find the registered Patient Chart capability under IP Management. In this synthetic profile, grant and revoke it with a disposable role and verify the corresponding Audit Log events. The capability check does not implement clinical Patient Chart screens.
3. Sign in as `reception.one@lifehis.test` in an independent browser session. Register a synthetic walk-in and note its UHID and token. Use **View in token queue**. Reload and search for the same UHID to verify it persisted.
4. Use a synthetic existing patient for the scheduled path. Open **View patient → Book appointment**, choose an available slot, book, then check in on its scheduled facility day. To exercise cancellation separately, book another slot and cancel before check-in. The same token should appear in the consultant's queue and preview after check-in repeats.
5. Return to IT Admin. Patient lookup, schedule and queue are available within that facility. Reception write actions require a reception role. The automated direct HTTP checks verify the server denies those writes even when the UI is bypassed.

```mermaid
flowchart LR
  Search[Patient search] --> Existing[Existing UHID]
  Search --> Register[New registration]
  Existing --> Booking[Book a consultant slot]
  Booking --> Checkin[Check in on the service date]
  Register --> Visit[Committed encounter and OP visit]
  Checkin --> Visit
  Visit --> Token[Token in the consultant queue]
```

UHID identifies the patient. The encounter and OP visit represent a particular visit, and the token places that visit in a consultant queue. *Ore patient-inu ore UHID. Puthiya visitinu puthiya visit recordum tokenum.*

1. Which identifier stays the same when the patient comes back?
2. Why does repeating check-in return the existing token?
3. Why does the Audit Log show a readable location change while PostgreSQL keeps a fuller protected snapshot?

## Project Reviewer update

The non-financial Administration workflows and the reception journey are ready for independent review in a separate synthetic preview. The receptionist can find a patient, book, check in and follow the token into the consultant queue. The team corrected a LAN-only submission failure and improved the plain-language Audit Log. Existing staff access, hospital data and the current LAN preview were protected.

## ZoeTicket technical log

Prepared a dedicated worktree from the tracked v16 preview baseline. Reproduced the insecure HTTP browser condition, corrected the OP retry-key generator and added patient/queue handoffs with stale selection checks. Kept IT Admin read access scoped and exercised direct forbidden writes. Wired scoped Hospital Settings into the OP header and token preview. Added migration 011 for allowlisted audit-read details and checked master persistence, authenticated history, rollback and dependency guards. Reviewed the original and connected v16 screens in Chrome. Automated and independent acceptance are separate checkpoints.
