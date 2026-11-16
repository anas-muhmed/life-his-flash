# Business rules, evidence and gaps

[OBSERVED] Probes use isolated Chrome, seeded data and staged handler state. They are evidence of demo behavior. [UNVERIFIED] All production policies, external systems and multi-user acceptance. [Probe evidence](evidence/handler-probes.json)

## Five highest-risk cross-module inconsistencies

| Risk | [OBSERVED] v14 evidence | [PROPOSED] enforcement |
|---|---|---|
| 1. OP refunds can cancel unrelated lab work | rfProcess matches UHID/service and Ordered (L2953–2963). A probe cancelled two matching samples from one refund. Previous Orders also uses loose matching in places (L2543–2558). | Exact order, bill and specimen line links. Verify refund only touches its eligible specimen. |
| 2. IP Billing and discharge lose authoritative history | discharge splices the admission row and its embedded detail (L1910–1914), confirmed by probe. ipDoFinal stores marker and checklist, and ipCalc uses mutable tariffs. | Retain admission and assignment intervals, freeze monetary snapshots, and serialize late charge vs finalization. |
| 3. Booking and clinical queue can diverge | apptBookSel permits two staged patients at the same slot (L1487–1493), confirmed by probe. Check-in repeats token generation, and registration and Walk-In write different records. callToken can set a previous In consult token to Done without Workbench signing (L1711). | Active slot uniqueness and schedule checks under lock. Exact appointment→encounter→token links and idempotent check-in. |
| 4. Partial dispensing loses the remainder from the queue | phDispense sets Partially dispensed. Only Pending appears (L3173, L3193–3203), confirmed by probe. Display may consult only latest pharmacy bill. | Track each line's prescribed, fulfilled and remaining quantity, every eligible lot and financial allocation. |
| 5. Repeated stock receipt duplicates destination stock | rcpSave credits the same issue again (L3660), confirmed by probe. GRN matches PO lines by item and independently validates each against open balance. | Lock and link exact source lines, unique receipt, aggregate requested quantities, and preserve source/transit/destination conservation. |

## Client decisions that block affected capabilities

| Owner | [OBSERVED] demo rule | [CLIENT DECISION] needed before live behavior | [PROPOSED] local work available meanwhile |
|---|---|---|---|
| Registration and OP | Mobile duplicate hint, 14-day same-doctor example with tariff fallback, OP registration quotes fees, Walk-In auto-posts, date fixed. | Identity and merge authority, shared family phone, which encounter qualifies for follow-up, window and missing rate, registration/visit charge timing, facility boundary and rescheduling rules. | Fixture lookup and slot races. Neutral identity and pricing interfaces. |
| IP and Nursing leads | Cash/Credit, browser ±7-day check, direct/approved transfer, zero-quantity tariff marker, manual checklist, MAR toggle. | Who reserves/overrides/backdates/approves, mandatory discharge and rent boundaries, clinical order/delegation authority, held/missed doses, timing and correction. | Common bed invariants and occupancy history. Dated dose design. |
| Billing and finance | OP scheme/item/bill discounts, GST/rounding, mixed tender and refund. No stored hold. IP credit, advances, final marker. | Authorized rates, tax/rounding allocation, permitted overrides, hold expiry/resume, tender reconciliation, refund controls, sponsor allocation, post-final correction and numbering. | Decimal calculator fixtures and append-only posting/reversal design. |
| Lab lead | Ordered-to-Reported, Validate separate from Edit, mock scan/static range. | Collection/receipt/release/signer scopes, rejected specimen/recollection, result invalidation/amendment, approved ranges and patient/clinician visibility. | Exact sample keys and result versioning. |
| Pharmacy, stores and procurement leads | Selected batch then sorted fallback, unconditional return restock, partial receipts/requests, Kerala GST example. | FEFO override/expiry rules, partial/remainder and lot return dispositions, counter-sale scope, over/short/rejected receipt policy, free-unit pricing and supplier credit/payment ownership. | Quantity conservation, disposition modeling and replay tests. |
| Security/privacy and operations | Demo identity, role union and partial ward checks, hardcoded actor names, fixed timezone/date context. | Actual staff/role scope and empty-scope meaning, dual control, facility timezone, hosting/region/PHI, retention, consent, backup/restore budget and data access. | Secure adapter interface, isolated local Postgres, denied-scope tests and safe metrics. |
| Legacy owner/DBA | Names and keys pending. | Choose naming parity, read integration, import, or shared production. Supply authorized sanitized schema. | Provisional mappings and repository boundary. No physical names in API. |
| Integration/operator owners | ABHA autofill mock, static notifications, SMS/WhatsApp/email/print alerts, settings toast. | Which capabilities are in scope, permitted providers/devices and roles, verified external receipts and what settings persist. | Honest previews and explicitly simulated states. |

## Other source facts

- [OBSERVED] The business date is fixed at L66–67 and L769, with literal date and year prefixes throughout. Browser time fills some display fields. Use the approved facility timezone/business day and server clock in Mode 2.
- [OBSERVED] L782–790 silently swallows full-snapshot save failures. L912–938 checks mapped click permissions while key, change and confirmation dispatch can call handlers directly. Explicit endpoint/field/resource scope must apply on every route.
- [OBSERVED] The audit viewer uses seeded and scattered events (L691–699, L3754). ipDoDel claims an event while removing the line (L3032). Some writes embed hardcoded authors. Persist actual employee and source actor separately.
- [OBSERVED] Hold and Settings Save only toast (L2862, L3826). Registration does not write displayed DOB/collection, SMS and PO email lack provider actions, and discharge does not create the claimed follow-up booking. Actual window.print is at L1689. fakePrint (L1442) is a toast.
- [UNVERIFIED] Fixture tax, clinical ranges, dose interpretations and business values as operating rules. Live activation needs agreement by the owners above.

## Slice 2 synthetic rule and decision record

| Topic | [OBSERVED] synthetic behavior | [CLIENT DECISION] for real workflows |
|---|---|---|
| Calendar and capacity | Facility day and 14 calendar-day window. Four half-hour slots per active fixture doctor from 09:00 to 10:30. Leave/closed fixture dates block claims. Unit capacity. | Confirm timezone, recurring sessions, time-grid/capacity, overbooking and exceptions. |
| One patient, one daily doctor appointment | A live booking prevents another for the same patient/doctor/day. Cancellation frees the slot and retains history. | Confirm repeat-visit and cancellation policies, lead times, reasons and approvals. |
| Arrival | Booked can check in during the scheduled facility date while roster is open. Clock-relative early/late arrival and no-show policies remain pending. | Confirm grace windows, follow-up and late/unavailable provider workflow, and who can override. |
| Queue | Staff explicitly call and complete tokens. Skip returns Waiting to the back; Call next verifies the current first Waiting token. | Confirm queue priority, recalling, escalation, clinical Workbench linkage and operational permissions. |
| Roster changes | Facility-scoped roster and closures are readable. Test-only seeding supplies dates and no notification is sent. | Confirm schedule editor authority, affected-patient remediation, rescheduling and notification approval requirements. |
| Scope and charging | Synthetic reception role can schedule, check in and manage facility queues. Queue observer can view/print. No charge is posted on booking or arrival. | Confirm production role/clinic assignments, payment and refund policy, confidentiality and data-retention authority. |
