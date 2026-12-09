# Zoe HIS session handoff

## Current checkpoint

- Application checkpoint `d4300a0` on `milestone/finance-accounts`. ZOE-SVC-002D is complete. No unfinished implementation task is currently authorized.
- Service create/edit includes facility-scoped tariff groups, effective dates, inline history and atomic saves. Existing billing uses the legacy pricing path. Review [service configuration](SERVICE_CONFIGURATION.md) and [prototype decisions](PROTOTYPE_DECISIONS.md) before related changes.
- Organization-wide branch management, payer-specific pricing, and billing-date policy await product decisions.
- The last implementation run passed the three focused service/tariff tests and nine OP/browser and two-hospital regression checks. One logical backup/restore check was skipped. Treat those as evidence for the recorded checkpoint only.

## Resume and hand back

1. Open the existing Zoe HIS checkout. On Anas’s workstation, `~/LIFE-HIS/zoe-his` points to it. Run `git status -sb` and `git log -5 --oneline`. Use the current local branch and inspect any uncommitted work before editing. The last recorded `company/main` was `525753d`, and `origin/main` has a different history. A pull or push requires a separate task.
2. Use `lifehis start` for the local review at `http://127.0.0.1:4183`. Verify the running app when the task needs it. Use synthetic data for tests.
3. Before handing back, update this file with the date, task, Git checkpoint or files in progress, exact checks run and their results, unresolved decisions, and the next authorized step. Put lasting engineering or product decisions in the existing project docs and link them here.
