# Mode 1 decisions

| Decision | Status | Reason and verification |
|---|---|---|
| Preserve exact v14 reference and v2 master in the package | [OBSERVED] | Exact-named Downloads files are identical by SHA-256. Source is reproducible. |
| Adopt v2 modular monolith with scoped repositories | [PROPOSED] | One local transaction can link authoritative stock, clinical and financial records. Reevaluate only with measured blockers. |
| Prefer explicit order/fulfillment/posting IDs | [PROPOSED] | v14 joins patient+service in refunds/results and can affect the wrong episode. Verify two same-test orders in same patient fixture. |
| Dated occupancy and dosage events, no destructive discharge | [PROPOSED] | v14 uses mutable active views and undated slot keys. Make history queryable and authority explicit. |
| Legacy scope, policies and live host | [CLIENT DECISION] | See [decision matrix](../BUSINESS_RULES_AND_GAPS.md) and [legacy impact process](../legacy-integration-plan.md). |
