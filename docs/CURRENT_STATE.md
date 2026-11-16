# Restart checkpoint

**Mode** [OBSERVED] Mode 1 discovery, review and teach. Waiting for explicit Mode 2 authorization. No implementation slice has started.

**Reference** [OBSERVED] LIFE-HIS-Flash (9).html v14, 680,221 bytes / 4,067 newline-terminated lines. v2 master supersedes old drafts. Exact Downloads duplicates matched SHA-256, and both reference inputs are included under reference/. The projectless workspace had no Git repository or commits.

**Changes** [OBSERVED] The package root has AGENTS.md, preserved reference inputs, blueprint, workflow/dependency/rules docs, full handler matrix and source indexes, architecture/invariants, provisional model and legacy CSV, owner guide, evidence/impact ledger and the build plan. Evidence scripts operate only on the preserved local demo and scratch output.

**Tests** [OBSERVED] Acorn parse returned 311 ACT, 12 SCREENS, 25 MODALS, seven DRAWERS, 53 seed keys and 78 ACT_PERM entries. Node / Chrome smoke and handler probes exited 0. Chrome confirmed 12 routes, 53 feature screens, registration without billing, patient/token persistence on reload, separate-browser-context isolation of localStorage, and six focused v14 behavior probes. See [evidence commands and outputs](evidence/README.md).

**Performance** [UNVERIFIED] API/DB measures and optimization deltas are NOT_MEASURED. See [benchmark protocol](metrics/README.md) and [ledger](metrics/engineering-impact-ledger.csv).

**Pending** [CLIENT DECISION] See [business decisions](BUSINESS_RULES_AND_GAPS.md) for clinical, financial, stock and facilities. Select the [legacy integration boundary](legacy-integration-plan.md), supply sanitized schema when available, and review eventual production data/hosting requirements. No credentials, legacy tables or actual policies were assumed.

**Next precise task** [PROPOSED] After explicit approval, start [Slice 1](PLAN.md). Establish repository/toolchain, local PostgreSQL migrations + synthetic fixtures, scoped identity/API plus a production-faithful browser registration vertical path, independent session tests and a pre-optimization patient lookup baseline. Use the v14 reference screenshots for visual regression. Do not deploy or import real hospital data.
