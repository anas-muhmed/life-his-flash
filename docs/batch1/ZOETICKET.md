# ZoeTicket · LIFE HIS Flash Batch 1

**Status:** Engineering verification and owner acceptance are separate. See the [evidence ledger](../evidence/batch1/README.md) and [owner exercise](OWNER.md).

- Verified both original HTML artifacts and continued from `a9a841c`. Recorded tile ownership before implementation and preserved the facility boundary despite the prototype's enterprise wording.
- Added versioned migration 007 with shared metadata/history installer, trigger and privilege checks, per-table safe repair, a dry-run and synthetic apply CLI. Ran actual PostgreSQL insert/update/delete, repair, idempotency, context and rollback checks.
- Added migration 008 for custom scoped roles and the protected audit projection. Registered a synthetic IP Patient Chart permission. Exercised denial, scoped role assignment, immediate grant/revoke effects, inactive roles, assignment idempotency and cross-facility rejection. Company routes rejected hospital access.
- Migration 009 adds the four Administration configuration tables and compatible enum and slot-time checks. Reused existing department and center relationships and the dated booking tables. Preserved built-in visit IDs, appointments and source references.
- Connected the v16 landing, center and department lists and dialogs. Implemented approved configuration, RBAC and audit screens using v16 components. Delegated actions remain disabled with accurate status. Stored no snapshot or secret in browser state beyond the normal session.
- Upgraded a distinct synthetic preview from migration 006, performed historical digest reconciliation, and verified persistence after restarting PostgreSQL and Fastify. Preserved the original profile.
- Collected raw Chrome evidence at 1649×929 and 1024×768, the PostgreSQL regression transcript, and paired audit provisioning measurements. No timesheet hours were estimated.

Pending decisions: enterprise versus facility ownership, approved store catalog and link lifecycle, legacy labels and cross-module clinical/Finance integration, and production tenant architecture. Batch 2 follows owner acceptance and company identity review.

**CEO/Nikhil update:** The v16 Administration screens now use the working backend. Hospital administrators can manage approved configuration and assign scoped roles. The audit log shows who made a change, and developers can add compliant history through one standard migration call. The isolated demo is ready for review. We still need your decisions on shared branch masters, the store catalog and rules, and the clinical consumers of visit and SOAP configuration.
