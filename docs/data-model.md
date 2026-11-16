# Provisional PostgreSQL domain model

[PROPOSED] Physical names in this document and [legacy mapping](legacy-schema-mapping.csv) are provisional. API objects use stable domain names and IDs. Every clinically or financially material relationship is an FK to a stable row or explicit source mapping. Preserve stable business identifiers (UHID, IP no., sample, Rx, bill, PO, GRN), scoped unique when necessary. Use UUID or generated surrogate IDs internally, server-issued numbers with uniqueness and retry semantics for human documents. No assumed legacy identifiers.

~~~mermaid
erDiagram
    PATIENTS ||--o{ ENCOUNTERS : receives
    APPOINTMENTS o|--o| ENCOUNTERS : schedules
    ENCOUNTERS ||--o| ADMISSIONS : anchors_inpatient_stay
    ENCOUNTERS ||--o| OP_VISITS : anchors_op_visit
    OP_VISITS ||--o{ OP_TOKENS : queued_by
    ADMISSIONS ||--o{ BED_ASSIGNMENTS : occupies
    BEDS ||--o{ BED_ASSIGNMENTS : tracks
    ADMISSIONS ||--o{ BED_TRANSFER_REQUESTS : requests
    ENCOUNTERS ||--o{ CONSULTATIONS : documents
    ENCOUNTERS ||--o{ VITAL_OBSERVATIONS : measured_in
    CONSULTATIONS o|--o{ CLINICAL_ORDERS : signs
    CLINICAL_ORDERS ||--o{ CLINICAL_ORDER_LINES : contains
    CLINICAL_ORDER_LINES o|--o{ LAB_SAMPLES : requests
    LAB_SAMPLES ||--o{ LAB_RESULT_REVISIONS : records
    PRESCRIPTIONS ||--o{ PRESCRIPTION_LINES : prescribes
    PRESCRIPTION_LINES ||--o{ PLANNED_DOSES : schedules
    PLANNED_DOSES ||--o{ MED_ADMIN_EVENTS : charts
    PRESCRIPTION_LINES o|--o{ DISPENSE_LINES : fulfills
    STOCK_LOTS ||--o{ STOCK_MOVEMENTS : traces
    DISPENSE_LINES ||--o{ STOCK_MOVEMENTS : issues
    BILL_HEADERS ||--o{ BILL_LINES : freezes
    BILL_HEADERS ||--o{ PAYMENT_ALLOCATIONS : settles
    BILL_LINES ||--o{ REVERSAL_LINES : reverses
    PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_LINES : requests
    PURCHASE_ORDER_LINES o|--o{ GOODS_RECEIPT_LINES : receives
    GOODS_RECEIPT_LINES ||--o{ STOCK_MOVEMENTS : increases
~~~

| Boundary | [OBSERVED] v14 model | [PROPOSED] normalization and constraints |
|---|---|---|
| Staff and org | employees, role.perms map, empRoles with arrays, serviceCenters/departments | employees maps auth_subject unique and internal employee_no. Roles, features, role_permissions, assignments and normalized ward/store grants. Service centers, departments, service groups, services, visit types and templates retain stable IDs and activation. |
| Patient and OP | patients.UHID, appointments, queue, opVisits and heterogeneous visits. MRN label generally shows UHID. | Patient is durable identity. Appointment is a slot reservation; OP visit is administrative encounter instance. Encounter is clinical context linked to OP visit/admission. Queue token tracks operational status and never stands in for patient. Consultant calendars, leave and slots separate. Normalize phone for search without assuming uniqueness. |
| IP and nursing | inpatients holds diagnosis, ward/bed, charges, summary/checks and billing terms. Beds.who and bedTransfers | admissions link patient/encounter, ward and admitting employee. Bed assignments and transfer reservations use exclusive active intervals by bed/admission, timestamps and actor. Optional exclusion/unique constraints per approved capacity. Discharge summaries and attestations linked, not lost by discharge. Nursing notes/tasks record author, ordering staff, status and policy. |
| Consult, orders and vitals | lazily initialized consults key by token/admission, visits and orderHist for history, opOrders for billing, vitalParams/vitals | Encounter-linked clinical revisions and signed notes with diagnoses. Scoped order sets/templates and lines. Orders can come from consult sign, authorized nursing/other sources. An order line remains distinct from execution/result and bill line. Observation sets own typed readings/unit/definition revision. |
| Laboratory and medication | labOrders combines order/sample/result in same row, LAB_PARAMS ranges by service code, Rx line data uses sig, MAR by IP/Rx ordinal/time | Stable sample linked to clinical order line or documented manual source, barcode scoped unique, audited stage events and versioned result components with units/ref-range snapshot. Prescription lines have structured schedule + sig snapshot, dated medication doses and immutable administration/correction events. |
| Money | OP bills + nested snapshot, refunds, IP embedded lines/extras/advances/settlement, pharmacy bills and returns | Accounts (scoped visit/admission), charge lines with rate/tax snapshot, bill headers/lines and rounding allocation, tenders and tender allocations, advances, invoice reversals/refund payments and approval chain. Store exact numeric quantities/rates and enforce approved integer minor-unit allocations and total reconciliation. Distinguish quote, draft, posted bill, reversal and refund execution. Effective-dated tariffs keep source history. |
| Supply and stock | items and reference masters. Batches(storeId,itemId,batch), purchaseOrders and GRN nested lines, stockDocs type/ref, opening/adjustments and various returns | Catalog/units/vendors/stores. Lot identity by item and source/manufacturer as approved, balance per lot/store/disposition. Signed movements include document/source line/actor and transit leg. PO/GRN/issue/receipt have header and line keys, separate paid/free/cumulative units. Dispense/return link exact lots. Vendor invoice reference distinct from GRN and vendor payment, which has no v14 ledger. |
| Audit and commands | audit string tuples, seq global numeric counters and local session | DB business number sequences, idempotency record unique in authenticated command scope, attend material audit event with actor, action, timestamp, request correlation and safe references. No patient notes or credentials in technical metrics. |

[PROPOSED] Index admitted balances and current due work via narrow partial/composite indexes, appointment slot/doctor/day, unique patient UHID, normalized phone and scoped name search, samples by status + priority/date, chronological encounter/charge and lot queues by store/item/eligibility/expiry. Derive query/index choices from actual plans and realistic synthetic volumes. Consider a stored projection only after measurements. PostgreSQL constraints and transactional checks protect correctness independent of index tuning.

[UNVERIFIED] Column types/ranges to be confirmed, identity and timezone semantics, legacy crosswalk, external interfaces and signed clinical/financial rules. Never infer legacy compatibility from the seed names/statuses. [Legacy integration plan](legacy-integration-plan.md)

## Slice 1 physical implementation

[OBSERVED] Migration db/migrations/001_foundation.sql implements the private his schema. Facilities own department/employee and patient scope. A patient ID participates with facility_id in the encounter FK. The encounter and service day bind the OP visit, and the visit and service day bind its one token. Service day and display year derive from the facility timezone through PostgreSQL. UHID and token display codes use sequences. Uniqueness does not require gap-free numbering.

Staff identities and sessions attach to scoped employees. Employee roles grant a small Slice 1 permission set. Department, consultant, service and New Visit tariff fixtures are read-only through the API. The enrollment catalog does not decide provider calendar capacity. Patient contact and DOB are validated inputs. Age is explicitly age at registration.

Registration commands have composite scope (facility_id, employee_id, command_key), normalized body hash and committed token FK. Audit events hold the authenticated actor and request correlation. Database grants exclude runtime modification/removal of audit rows. The current OP token status is Waiting. Further states require Slice 2 or later migrations. All physical names remain provisional in the [legacy mapping CSV](legacy-schema-mapping.csv).

### Mobile lookup access path

Migration 002 adds a non-unique B-tree on normalized mobile. The query retains facility filtering, ordered UHID results and the existing return limit. Shared household numbers remain valid. [Measured selection](evidence/slice-1-acceptance/README.md)

## Slice 2 physical implementation

[OBSERVED] Migration 003 adds `consultant_days` (facility, doctor, date) and `schedule_slots` (stable UUID and exact time-grid key). `appointments` stores scoped patient, slot, provider and date. A partial unique index prevents two live claims, including Checked-in claims. A second partial unique index enforces the synthetic same-patient/consultant/date rule. A per-facility/per-staff booking UUID identifies a replay.

An optional unique `encounters.appointment_id` and contextual FK bind the encounter to its appointment, facility, patient, doctor and day. Existing FK/unique links protect the OP visit and token. `appointment_events` and `op_queue_events` keep append-only runtime histories. Migration 003 backfills the existing queue in issuance order with revision 0 and extends token statuses to Waiting, Called and Done. Queue actions use the token revision and an advisory transaction lock scoped to consultant, facility and day. [Migration](../db/migrations/003_op_scheduling.sql)
