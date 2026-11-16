# Regression tracker from Mode 1

[OBSERVED] The original v14 fixture probes reproduce all five cross-module risks. Run node docs/evidence/tools/probes.cjs against the preserved demo using its evidence instructions. The following acceptance cases apply to the new API and database. [Mode 1 raw results](evidence/handler-probes.json)

| ID | Original risk | Verified state and target | Required regression |
|---|---|---|---|
| RH-01 | OP refund cancels multiple samples by UHID and service code | [PROPOSED] Slice 4. Patient and encounter IDs are ready for exact linkage. | Create two orders for the same patient/test. Refund one bill line. Prove only its eligible specimen changes and replay is safe. |
| RH-02 | Discharge loses admission history and final bill lacks a snapshot | [PROPOSED] Slice 5. Patient and encounter history foundations exist. | Race finalization against a charge. Freeze settlement allocations. Discharge preserves the stay and bed history and only the intended bed becomes Cleaning. |
| RH-03 | Stale appointment selections claim one slot. Check-in can reissue a token. | [OBSERVED] Slice 2 enforces one active booking per scoped slot, and concurrent check-ins replay one persisted chain. Registration’s Appointment label remains descriptive. | Two receptionists race one slot. Only one booking wins. Repeating its check-in uses the same encounter and token. |
| RH-04 | Partial dispensing hides the Rx remainder | [PROPOSED] Slice 7. | Issue part, reload elsewhere, fulfill the balance. Replay with concurrent low stock. Reconcile cumulative quantity, batches and charges. |
| RH-05 | Replayed receipt duplicates destination stock | [PROPOSED] Slice 6. Registration proves the transaction/replay pattern. | Race and replay acknowledgment on the same issue. Source, transit and destination reconcile with no duplicate stock. Include partial and free-unit receipts. |

Slice 1 integration tests cover 12 overlapping retries, wrong-scope rejection, shared-phone concurrency, forced rollback and append-only audit. Browser tests cover the registration workflow and separate staff contexts.

## Acceptance follow-up

| Risk | Resolution and regression |
|---|---|
| A generic slip control could open the wrong patient’s token | Confirmed registration or explicit queue-row selection only. Chrome verified the selected slip and print document text. Physical printer integration remains unverified. |
| Session switching could lose a pending retry or leave a stale staff view | The opaque key is scoped to staff and facility in the browser tab. Sibling tabs clear stale staff data. The API rejects a conflicting authenticated context before writing. Chrome tested lost reply, reauthentication and replay. A closed tab can lose the recovery key. Verify an uncertain registration in scoped search before issuing a new one. |
| Rejected roster selection could keep stale options | Refresh the roster, preserve entered demographics and require a fresh doctor selection. The inactive-doctor regression checked this path. |
| Exact-mobile queries saturated the control | Compact non-unique B-tree met read, write, WAL and space gates. Scope, shared numbers, truncation and order matched across every arm. The wider candidate was rejected. Hosted workloads need separate validation. |

The original five cross-module risks remain mapped to their planned slices. RH-03 passed the local synthetic acceptance tests. A direct runtime-role duplicate insert failed the partial unique index. Forced check-in audit failure, cancellation vs check-in, branch/observer isolation and stale queue actions were checked. The remaining four risks retain their planned slices. [Slice 2 evidence](evidence/slice-2/README.md)
