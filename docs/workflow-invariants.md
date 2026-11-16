# Proposed invariants

[PROPOSED] Implement and exercise these with synthetic fixtures. Clinical exceptions and financial authority depend on the [client decisions](BUSINESS_RULES_AND_GAPS.md).

| Invariant | Enforcement | Acceptance fixture |
|---|---|---|
| Correct patient and encounter | Immutable IDs and FKs, constrained read/write selection, resolve patient from active scoped encounter. | Two visits for one patient and two patients with a shared phone. Mismatched selection writes nothing. |
| Slot and token uniqueness | Claim dated slot under schedule/capacity lock, uniqueness for approved capacity, token links exactly one check-in. | Two users pick same single-capacity slot. One wins. Retried check-in reuses token. |
| Consistent occupancy and reservation | Stable lock order over admission and affected beds. Exact reservation, no overlap, explicit cleaning readiness. | Race direct vs approved transfer vs admission, stale original bed, concurrent discharge. |
| Exact fulfillment | Stable order/Rx line IDs for specimens, charges, stock, returns and payments. | Same UHID, repeated same service and drug across different orders. Cancel/refund only related lines. |
| Signed clinical history remains queryable | Immutable signed/result revisions, dated planned doses and correction events. | Draft and approve in separate roles. Held/corrected doses retain lineage across day boundary. |
| Monetary precision and single posting | Server calculator and approved rounding. Immutable snapshots and allocations. Lock on final and refund. | Split tenders, zero tariff, partial/full refund/retry, charge vs final settlement. Reconcile totals. |
| Nonnegative sellable stock and conservation | Lot eligibility and locks, signed movement and balance together. Positive quantity and unique source posting. | Partial/remainder, expiry, replay, GRN free units and in-transit conservation. Later invalid line rolls all back. |
| Scoped authorization and trace | Each command checks feature+record+field/actor. Commit safe audit with transaction. | Denied input routes and changed scopes, actual actor vs provider, audit failure rollback and retry without duplication. |
| Honest presentation | Pending/error/confirmed indicators, status from committed values and stable selected entity. | Refresh and second signed-in browser agrees. Simulated network failure reports error and makes no false success claim. |
