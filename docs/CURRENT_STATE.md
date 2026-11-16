# Restart checkpoint

**Mode** [OBSERVED] Mode 2, Slice 1 complete and locally verified. The owner authorized Slice 1 only. Slice 2 waits for review and authorization.

**Reference and source snapshot** [OBSERVED] The unchanged v14 HTML is 680,221 bytes with SHA-256 2653117d3b518af4aaeb8ae954b38d4ab0924faa5f7b2e503534772739373127. The v2 master is preserved. The verified implementation and measured source snapshot is Git commit 709c69351bb6979ee3850956bdaddb6fb0b6650f. [Source manifest](evidence/slice-1/source-manifest.sha256)

**Working slice** [OBSERVED] Local Fastify/API, scoped synthetic staff session, core master reads, original-style OP registration and queue, patient search, token preview, unposted billing handoff. PostgreSQL transaction, audit, role grants, foreign keys, business sequences and retry uniqueness verified. See [implementation progress](implementation-progress.md) and [journal](ENGINEERING_JOURNAL.md).

**Test result** [OBSERVED] npm test exit 0 with 11 passed. Chrome used five independent staff profiles and retried successfully after a dropped committed response. Three screenshots, test output and reproduction commands are linked from [evidence](evidence/slice-1/README.md).

**Performance** [OBSERVED] At 100,003 synthetic patients, 50 paced search VUs, three measured runs, median p95 62.38 ms and two DB calls. At 10 write VUs, three measured runs, median registration p95 57.31 ms and 12 DB calls. Zero observed workload errors. 960 warm-up and measured writes reconciled. No optimization delta. [Baseline and SQL plans](evidence/slice-1/README.md)

**Pending** [CLIENT DECISION] Real patient matching/merge, OP schedules/capacity/charges, timezone, staff issuer and scope rules, clinical and financial authority, hosting/retention and legacy schema access. Legacy table names remain PENDING. [Business rules](BUSINESS_RULES_AND_GAPS.md) · [Risk regression tracker](RISK_REGRESSION_TRACKER.md)

**Next executable task** [PROPOSED] After authorization, keep this baseline pinned and design the Slice 2 appointment claim and visit/check-in transaction. Model dated capacity, leave and provider schedule, exact appointment→encounter→Waiting token link and an idempotent check-in. Start with two independently signed-in receptionists racing the same synthetic unit-capacity slot. Resolve affected policies before live activation.

## Acceptance checkpoint

The focused Slice 1 pass verified all displayed in-scope controls, same-browser staff changes, and migration 002 on local PostgreSQL. The compact non-unique mobile B-tree met the planned gates. The wider candidate failed the registration p95 gate. The original v14 bytes and original performance artifacts match the previous checkpoint. [Control inventory](evidence/slice-1-acceptance/UI_INTERACTION_AUDIT.md) · [Matched evidence](evidence/slice-1-acceptance/README.md)

Slice 2 awaits authorization. Keep synthetic acceptance and hosted readiness separate.
