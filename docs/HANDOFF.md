# Zoe HIS session handoff

## Current checkpoint

- Application checkpoint `1dba7de` on `milestone/finance-accounts`. The enhanced ZOE-SVC-003 workspace and branch comparison are live on the synthetic 4183 review.
- Service create/edit includes facility-scoped tariff groups, effective dates, inline history and atomic saves. Existing billing uses the legacy pricing path. Review [service configuration](SERVICE_CONFIGURATION.md) and [prototype decisions](PROTOTYPE_DECISIONS.md) before related changes.
- Organization-wide branch management, payer-specific pricing, and billing-date policy await product decisions.
- The latest six-file regression run passed all 26 tests, including the logical backup and restore. The local live Chrome workflow passed at desktop and laptop sizes.

## 9 December 2026 session check

- Reconciled the shared handoff with `milestone/finance-accounts` at `4dfad08`, the handoff documentation commit on top of application checkpoint `d4300a0`.
- `git status -sb --untracked-files=all` exited 0 and showed a clean worktree before this update. The branch was 46 commits ahead of and 40 behind the local `origin/main` tracking ref. `git log -5 --oneline` and `git show --stat --oneline HEAD` exited 0 and confirmed the checkpoint.
- `sha256sum 'reference/LIFE-HIS-Flash (9).html'` exited 0 and matched the v14 reference hash in [Current state](CURRENT_STATE.md). This was a documentation-only checkpoint review. The application and database tests were not rerun.
- Next authorized step is to await Anas’s next task. The product decisions above remain open.

## ZOE-SVC-003 Phase 0 · 9 December 2026

- Verified `milestone/finance-accounts` at `4dfad08` with `d4300a0` as the latest committed application change. `git status -sb`, `git log -7 --oneline`, and `git diff --check` exited 0. The existing local edits in `tests/services-tariff-browser.test.mjs`, `web/reference-admin-bridge.js`, `web/service-catalogue.css` and `web/service-catalogue.js` were preserved. Those edits remove the Tariff Group Manager entry point and its browser coverage from the service workspace and add a bulk revision demonstration. Reconcile them before Phase 2 to preserve the approved workflow.
- Loopback HTTP checks on port 4183 exited 0. `/`, `/health` and `/ready` returned 200, readiness reported `router-and-directory`, and unauthenticated service and tariff-group listings returned 401. The exact served source revision was unverified.
- Two Node `pg` probes exited 0. They used each synthetic runtime role against the port in `.finance-preview/postgres/postmaster.pid`, with `BEGIN READ ONLY`, `SELECT` and `ROLLBACK`. Both customer identity checks matched. Each database contained `MAIN` and `BRANCH`; service counts were 39 and 2 in A, and 26 and 2 in B. Only A `MAIN` had enabled tariff mappings and revisions, two of each. In both databases, `pg_constraint` showed only service visit types and tariff revisions as incoming service FKs. All eight required metadata columns, canonical timestamps, actor IDs and `his.z_service_tariff_revisions` were present on or for the revision table.
- Recommended for approval is a tenant-local logical service linked explicitly to facility-local `his.services` records. Retain `(facility_id,id)` keys, existing billing inputs, branches in `his.facilities` and existing local tariff group/revision relationships. A single tenant transaction can cover all authorized changes after per-facility grants, validation, conflict handling and target-facility audit routing are in place. Existing sessions and save routes are single-facility.
- Await owner approval of the model and field ownership, authorized grant model, service reconciliation and code policy, and location scope. Confirm where the approved Tariff Group Manager should remain reachable when reconciling the local edits. Phase 1 implementation is pending that decision. No migrations, application edits, Chrome testing, benchmark or backup/restore drill in this phase.

## ZOE-SVC-003 Phase 1 · 9 December 2026

- Commit `fc42b85` adds migration 022, tenant-local service identity links, facility grants, consistent shared field updates and scoped service and tariff API contracts. [Model, API and reproduction commands](SERVICE_CONFIGURATION.md#zoe-svc-003-phase-1).
- `npm run build` and the documented six-file `node --test --test-concurrency=1` command both exited 0. The final run passed 25 tests with zero skipped, including synthetic 021 upgrades, simultaneous shared edits, a failed link rollback, tenant isolation, audit attribution, tariff resolution, OP and two-hospital Chrome checks. PostgreSQL 18.6 restored Hospital A into a separate database and verified 35 history tables, 14 business tables and 22 migration checksums while Hospital B matched its pre-restore snapshot. The original tariff-group Chrome test also passed in a separate run.
- The running 4183 preview answered readiness. Its existing databases were outside the Phase 1 test migration. No real staff grants were issued. Grant provisioning uses the database owner pathway until an approved administration workflow is built.
- Four pre-existing working-tree files remain outside the checkpoint. They cover the bulk tariff demo, its styling and browser test, and service workspace back navigation. Tariff Group Manager controls were restored alongside the demo in the local service workspace. The modified browser test still seeds groups directly for its demonstration coverage.
- Next authorized step is owner review. Phase 2 would connect the scoped API contracts to the unified branch workspace and needs the review environment to run migration 022 with synthetic grants.

## ZOE-SVC-003 branch workspace · 9 December 2026

- Commit `e16428f` delivers the unified facility workspace and atomic save route on top of migration 022. Both existing synthetic 4183 databases were backed up and upgraded from 021. The preview was verified against the local build using the bytes of `reference-admin-D3TQkTWj.js`.
- Sign in as the synthetic `it-admin` and open **Review fixture · Ultrasound** in Services & Tariff Master to compare MAIN and BRANCH. The standalone Tariff Group Manager moved to the Administration landing page. The bulk tariff demo, styling and workspace back navigation were reconciled into the implementation checkpoint.
- `npm run build`, `node scripts/verify-service-workspace.mjs`, and the documented six-file Node regression command exited 0. The regression run passed 26 tests with zero skipped, including the separate PostgreSQL 18.6 restore. The live Chrome 156 workflow verified distinct prices, a shared rename, explicit branch authorization, rollback, and unchanged saved records after the failed save. It captured nine screenshots in `test-results/service-workspace` with build, live and regression logs.
- Live evidence uses only the synthetic tenant databases. Legacy billing pricing still uses existing inputs. Bulk revision is demonstration-only and grant provisioning remains an administration operation at the database level. [Workflow and verification](SERVICE_CONFIGURATION.md#branch-workspace)

## ZOE-SVC-003 tariff comparison and workspace refinement

- Review **Review fixture · Ultrasound** using synthetic Hospital A IT Admin at port 4183. Compare authorized branch prices in the unified form. **Review fixture · Main-only service** shows an inactive price and a branch without service configuration.
- Both synthetic tenant databases were backed up and upgraded to migration 023. Hospital A has six explicitly linked fixture groups and three audited comparison identities. Hospital B has no comparison links. The live verification matched the served Administration bundle to the local build.
- `npm run build`, `node scripts/verify-service-workspace.mjs test-results/service-workspace-enhanced` and the documented six-file PostgreSQL and Chrome regression command exited 0. The suite passed 26 tests with zero skips. PostgreSQL restore verified 36 audit tables, 16 business tables and 23 migration checksums. The live review inspected 1920×1080, 1600×900 and 1366×768. Screenshots and logs are under `test-results/service-workspace-enhanced`.
- The tenant database owner maintains explicit group equivalences. Room tariff integration awaits a persisted facility-scoped accommodation category master. Posted billing pricing policies remain open. Bulk revision continues as a demonstration. [Branch tariff configuration and integration dependency](SERVICE_CONFIGURATION.md#branch-tariff-comparison)

## Resume and hand back

1. Open the existing Zoe HIS checkout. On Anas’s workstation, `~/LIFE-HIS/zoe-his` points to it. Run `git status -sb` and `git log -5 --oneline`. Use the current local branch and inspect any uncommitted work before editing. The last recorded `company/main` was `525753d`, and `origin/main` has a different history. A pull or push requires a separate task.
2. Use `lifehis start` for the local review at `http://127.0.0.1:4183`. Verify the running app when the task needs it. Use synthetic data for tests.
3. Before handing back, update this file with the date, task, Git checkpoint or files in progress, exact checks run and their results, unresolved decisions, and the next authorized step. Put lasting engineering or product decisions in the existing project docs and link them here.
