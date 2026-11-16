# Mode 1 decisions

| Decision | Status | Reason and verification |
|---|---|---|
| Preserve exact v14 reference and v2 master in the package | [OBSERVED] | Exact-named Downloads files are identical by SHA-256. Source is reproducible. |
| Adopt v2 modular monolith with scoped repositories | [PROPOSED] | One local transaction can link authoritative stock, clinical and financial records. Reevaluate only with measured blockers. |
| Prefer explicit order/fulfillment/posting IDs | [PROPOSED] | v14 joins patient+service in refunds/results and can affect the wrong episode. Verify two same-test orders in same patient fixture. |
| Dated occupancy and dosage events, no destructive discharge | [PROPOSED] | v14 uses mutable active views and undated slot keys. Make history queryable and authority explicit. |
| Legacy scope, policies and live host | [CLIENT DECISION] | See [decision matrix](../BUSINESS_RULES_AND_GAPS.md) and [legacy impact process](../legacy-integration-plan.md). |

| Slice 1 decision | Status | Reason and verification |
|---|---|---|
| Native PostgreSQL fallback for working local runs | [OBSERVED] | Docker daemon access was denied. Real PostgreSQL 18.6 ran on loopback. Compose remains an available option. |
| Staff-scoped synthetic identity adapter | [OBSERVED] | No remote credential or project was used. Verified generated accounts, hashed sessions and independent operator grants. |
| Explicit SQL repository over query-builder dependency | [OBSERVED] | Approaches remain SQL-transparent. Typed projections keep physical names out of application workflows and enable query-plan reproduction. |
| Idempotency per facility/actor/command | [OBSERVED] | Unique DB claim prevents retry duplication. Shared contact remains valid without deciding merge policy. |
| Narrow roster lock function | [OBSERVED] | Holds master rows during registration while preserving a read-only application role for those masters. |
| Keep measured baseline before indexing | [OBSERVED] | Captured current profile, query plans and reconciliation. Candidate scoped mobile index requires a matched experiment. |
