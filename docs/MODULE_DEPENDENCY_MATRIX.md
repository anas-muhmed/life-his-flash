# Module and event dependencies

[OBSERVED] V14 shares in-memory entities and one browser snapshot. [PROPOSED] The same handoffs use scoped read projections and committed records inside one modular monolith. No asynchronous transport is assumed.

~~~mermaid
flowchart TB
    A["Administration: staff, masters, tariffs"] --> OP["OP Management"]
    A --> IP["IP Management"]
    A --> W["Doctor Workbench"]
    A --> O["OP Billing"]
    A --> B["IP Billing"]
    OP --> W
    OP --> IP
    IP --> W
    IP --> N["Nursing"]
    N --> IP
    W --> O
    W --> L["LIS"]
    W --> P["Pharmacy"]
    W --> B
    N --> L
    N --> P
    N --> B
    O --> L
    L --> W
    P --> N
    P --> B
    Q["Purchase"] --> S["Inventory and Stores"]
    S --> Q
    P --> S
    S --> P
    B --> IP
    OP --> D["Dashboard"]
    IP --> D
    O --> D
    B --> D
    L --> D
    Q --> D
~~~

| Handoff | [OBSERVED] producer/records | [OBSERVED] consumer and join | [PROPOSED] owner and keys |
|---|---|---|---|
| Staff, permissions, org and service master | Admin, serviceCenters/departments/groups/services/employees, roles, empRoles | Every module by source IDs, shell by session.user, Nursing via userWards | Administration owns stable FKs, approved action and location scopes, effective-dated configuration. |
| Patient registration | registerPatient saves patients/queue | Search, admissions, OP/IP desks, LIS, Pharmacy, Workbench by UHID | Patient repository owns stable patient_id and alternate UHID. |
| Booking, schedule and leave | apptBookSel, leaveSave/Revoke, sch actions | OP grid and availability by doctorId/date/slot | Scheduling owns dated slot/booking, leave and calendar version. |
| Visit and check-in | registerPatient/apptCheckin/wiSave write queue. WiSave also creates opVisits and bill | Workbench by token, doctor and patient; OP Billing receipt | OP owns visit and token. Stable token_id/encounter_id, optional appointment_id. |
| Vitals | vSave vitalParams and vitals (enc, ref, uhid) | Workbench and Nursing. LatestVitals joins by UHID | Clinical observation set has encounter_id and reading IDs, measured time, definition version. |
| Signed OP consultation and order | wbSubmitOP writes visits/opOrders/orderHist/prescriptions | Services queue by order no and service; Pharmacy by Rx. History by UHID/doctor/day | Clinical owns signed revision and exact order_line_id. |
| Admission and beds | admit/doTransfer, Nursing btSave/btConfirm/btCancel | inpatients, beds, bedTransfers shared by Ward, Workbench, Billing and Dashboard | IP owns admission, assignment interval, reservation and transfer_request_id. |
| IP services, note and Rx | wbSubmitIP/nwSubmitSvc/Med/All, nwSaveNote | IP Billing via inpatients.lines, LIS G02, Pharmacy Rx, nursing notes and order history | Stable order line, nursing note and clinical actor references. Charges and samples link exact source. |
| Medication chart | nwMar derives slots from prescriptions. MarTog writes mar | Nursing, based on admission/Rx/line ordinal/time | Dated planned_dose_id and versioned administration events. Separate dispense reference where policy requires it. |
| OP bill/refund | opbGenerate/wiSave/rfProcess | LIS ordered/cancelled, Previous Orders, dashboard and receipts | Finance owns bill/tender/allocations/reversals. Link exact source lines. |
| LIS lifecycle | Billing/consult/nursing/labCreate. LabNext/labSave/labValidate | Worklist, results drawer, clinician history matches UHID + service in places | LIS owns sample and result revisions. Exact source and release scope. |
| Pharmacy issue and return | phDispense/wSave/retProcess | batches, IP extras by ipNo, history and receipts | Pharmacy owns dispense/return line, Stock owns movement, Finance owns bill/credit. One transaction. |
| IP account clearance | Admission/clinical/nursing/pharmacy charges, advances, terms and ipDoFinal | IP Billing, Dashboard, discharge checkbox | Finance owns immutable charges, snapshots/payments and account eligibility. IP owns discharge. |
| Indent, issue, receipt, return | indRaise/rqSave and issSave/Reject, rcpSave, invRetSave | stockDocs via ref/issue no, batches and stock report, pharmacy availability | Inventory owns request and issue lines, in-transit movement, destination receipt and lot movement. |
| Procurement and corrections | PO create/approve/reject, rolConvert, grnSave/prSave, opening and adjustment | PO balance, GRN, stock report, purchase/dispense history | Purchase owns PO/GRN/vendor invoice links by line. Inventory owns ledger. Supplier accounting remains policy-dependent. |
| Aggregates and audit | Dashboard, seed audit plus scattered local writes | Operators and Admin | Scoped Dashboard aggregates. Immutable material audit with actual actor and safe IDs. |

[UNVERIFIED] Actual payer, external lab/analyzer, supplier-accounting, document/publisher and device integrations. Feature boundary is the [12-module blueprint](HIS_SYSTEM_BLUEPRINT.md).
