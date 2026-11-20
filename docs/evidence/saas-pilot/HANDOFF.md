# SaaS pilot · management handoff

## CEO update

We proved that the same LIFE HIS application can serve two synthetic hospitals using separate PostgreSQL databases on one server. Both hospitals used the existing Administration screens and kept their own departments, patients and audit history. We tested that a wrong hospital connection is refused and the correct hospital name prints on each report. We restored one hospital into a separate database and checked that the other hospital’s records and audit history stayed the same. The existing tester preview remained available. This pilot is ready for engineering review. Batch 1 tester sign-off and any production rollout remain separate decisions.

## ZoeTicket technical log

- Verified the original checkout at `26c5691` and LAN readiness. Created the separate `pilot/multi-hospital-saas` worktree and checkpointed the existing local Audit Log and tester-preview changes at `b84b5d7`.
- Added trusted tenant routing around the shared Fastify app, a signed customer binding to the existing staff session, a membership check against the actual identity returned from the selected database, explicit request context and a database/login/marker check on every new lease.
- Added a bounded and lazy pool registry with idle cleanup, connect timeouts, saturation handling and a drain on close. Preserved existing server and browser behavior when tenant routing is disabled. Pilot browser state carries the customer in the stale-session header and registration retry key.
- Added scratch-cluster-only provisioning using dedicated runtime roles, separate ownership, existing migrations plus the existing audit scanner. Rerunning validates the existing database; collision and partial cases fail without resetting it.
- Used real Dept API writes, audited rows and two Chrome contexts on the same server. Verified overlapping patient identifiers, cross-hospital patients and audit isolation, facility and role denial, wrong-pool rejection, customer-specific PDF text and logical restore.
- Investigated and corrected setup failures during test development. The project’s TypeScript ES2023 target required a standard Promise executor for pool drain. Alternate test configs now retain the registered membership targets. The logical backup command clears inherited PostgreSQL client environment variables instead of setting an empty service name.
- Four PostgreSQL backends were observed in the 40-request interleaving test. No performance improvement, production readiness, cloud cost or hours worked are claimed. See the [full test transcript](test-run.txt).
- Next actions after review are a managed tenant directory, secrets and sign-in routing design, reviewed worker-based provisioning, restore operations, cross-process connection limits, and independent acceptance. Company Super Admin and real hospital onboarding remain outside the pilot.
