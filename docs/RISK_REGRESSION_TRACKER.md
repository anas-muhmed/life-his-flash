# Regression tracker from Mode 1

[OBSERVED] The original v14 fixture probes reproduce all five cross-module risks. Run node docs/evidence/tools/probes.cjs against the preserved demo using its evidence instructions. The following acceptance cases apply to the new API and database. [Mode 1 raw results](evidence/handler-probes.json)

| ID | Original risk | Slice 1 state and target | Required regression |
|---|---|---|---|
| RH-01 | OP refund cancels multiple samples by UHID and service code | [PROPOSED] Slice 4. Patient and encounter IDs are ready for exact linkage. | Create two orders for the same patient/test. Refund one bill line. Prove only its eligible specimen changes and replay is safe. |
| RH-02 | Discharge loses admission history and final bill lacks a snapshot | [PROPOSED] Slice 5. Patient and encounter history foundations exist. | Race finalization against a charge. Freeze settlement allocations. Discharge preserves the stay and bed history and only the intended bed becomes Cleaning. |
| RH-03 | Stale appointment selections claim one slot. Check-in can reissue a token. | [OBSERVED] Registration enforces one token per visit and replay safety. [PROPOSED] Slot and check-in remedies in Slice 2. The registration Appointment label is descriptive. | Two receptionists race one slot. Only one booking wins. Repeating its check-in uses the same encounter and token. |
| RH-04 | Partial dispensing hides the Rx remainder | [PROPOSED] Slice 7. | Issue part, reload elsewhere, fulfill the balance. Replay with concurrent low stock. Reconcile cumulative quantity, batches and charges. |
| RH-05 | Replayed receipt duplicates destination stock | [PROPOSED] Slice 6. Registration proves the transaction/replay pattern. | Race and replay acknowledgment on the same issue. Source, transit and destination reconcile with no duplicate stock. Include partial and free-unit receipts. |

Slice 1 integration tests cover 12 overlapping retries, wrong-scope rejection, shared-phone concurrency, forced rollback and append-only audit. Browser tests cover the registration workflow and separate staff contexts.
