# End-to-end HIS workflows

[OBSERVED] Solid arrows describe v14 local flows and UI handoffs. Dotted arrows describe policy-dependent or future links. The labels name the records/commands a maintainer can trace in the preserved HTML. [PROPOSED] The same successful steps will cross authenticated desks using stable IDs and transactional writes. The [dependency matrix](MODULE_DEPENDENCY_MATRIX.md) lists who reads each output.

## OP registration, appointment, consultation, fulfillment and payment

~~~mermaid
flowchart TD
    Patient["Patient identity: UHID"]
    Register["OP Registration: registerPatient"]
    Appointment["OP Appointments: apptBookSel"]
    Walk["Walk-In: wiSave"]
    CheckIn["Check in: apptCheckin"]
    Token["Waiting token in Token Queue"]
    Consult["Workbench: wbStart, then wbSubmitOP"]
    Services["Pending doctor service lines"]
    Rx["Prescription lines"]
    Billing["OP counter: opbGenerate posts bill and payment"]
    LIS["Laboratory G02 sample Ordered"]
    Pharmacy["Pharmacy dispense and bill"]
    Report["Validated then Reported"]
    Review["Workbench Previous Orders and patient history"]
    Refer["Admission form prefilled if recommended"]
    Register --> Patient
    Register --> Token
    Patient --> Appointment --> CheckIn --> Token
    Patient --> Walk -->|"same demo date"| Token
    Walk -->|"consultation tariff / possible zero"| Billing
    Token --> Consult
    Consult --> Services --> Billing
    Billing --> LIS --> Report --> Review
    Consult --> Rx --> Pharmacy --> Review
    Consult --> Review
    Consult --> Refer
~~~

[OBSERVED] The Walk-In command creates its own consultation bill, separate from OP service posting by opbGenerate. Registration quotes a consult and registration fee. Save itself writes identity and queue; Reg to Bill is a separate user action. OP doctor service orders only reach LIS through a posted G02 OP bill, whereas IP can enqueue LIS on sign. Queue Done may also be set directly by OP desk act doneToken. Canonical record ownership and charge triggers require adjudication. L1348–1426, L1487–1570, L1657–1674, L2164–2210, L2871–2883.

**Check:** Does booking a future slot put someone into today's queue? **Answer:** Booking alone does not. The check-in action is a distinct handoff, and Walk-In's future-date branch saves a booking with no current queue entry.

## IP admission, transfer, settlement and discharge

~~~mermaid
flowchart LR
    MRN["Select patient by UHID"] --> Admit["admit: choose eligible bed and payer"]
    Admit --> Bed["Occupied bed + active inpatients row"]
    Admit --> Account["IP account: bed and admission charges"]
    Bed --> Care["IP consult, nursing census and vitals"]
    Care --> Request["btSave: Pending transfer; target Reserved"]
    Request --> Confirm["btConfirm: target Occupied, old bed Cleaning"]
    Request --> Cancel["btCancel: release matching hold"]
    Bed --> Direct["Bed Board doTransfer: direct move"]
    Care --> Account
    Account --> Interim["Interim snapshot view; account open"]
    Account --> Final["ipDoFinal: final marker and bill check"]
    Final --> Checks["Discharge summary and checks"]
    Checks --> Discharge["discharge: removes demo admission"]
    Discharge --> Clean["Bed Cleaning"]
    Confirm --> Clean
    Direct --> Clean
    Clean --> Ready["bedReady: Vacant"]
~~~

[OBSERVED] The direct transfer modal claims next billing day tariff without posting it. Nursing confirmation appends a zero-qty line. Bed history survives only where represented by a transfer document. Discharge removes the active inpatients row with its embedded detail. The UI does not create an OP appointment despite its toast. [PROPOSED] Admitted/discharged are retained states and bed assignments form dated intervals. The ward calendars that determine rent and physical turnover are [CLIENT DECISION]. L1820–1915, L2706–2738, L3085–3091.

**Check:** What changes when a transfer is requested? **Answer:** The destination is reserved, while the patient and their active admission stay in the original bed until confirmation.

## Nursing care, orders and medication administration

~~~mermaid
flowchart TD
    Census["Nursing Station: ward, patient, admission"] --> Note["Quick note / nursing instruction"]
    Census --> Vitals["Vital Signs Capture"]
    Census --> WB["Nursing Workbench"]
    WB --> Svc["Service orders: nwSubmitSvc"]
    WB --> Med["Medication orders: nwSubmitMed"]
    WB --> Both["Place both: nwSubmitAll"]
    Both --> Svc
    Both --> Med
    Svc --> Account["IP charge and order register"]
    Svc -->|"G02"| LIS["Lab sample"]
    Med --> RX["IP Rx / Pharmacy queue"]
    RX --> MAR["MAR slots derived from prescription sig"]
    MAR --> Given["Given"]
    Given --> Held["Held"]
    Held --> Due["Due again by deletion"]
    MAR -.-> Missed["Missed or correction policy pending"]
~~~

[OBSERVED] Workbench shows ordering doctor, cross-consult and optional reason. An Rx and dispense do different jobs: the Rx requests medicine, dispense moves stock, MAR charts a dose. MAR keys use Rx, line ordinal and time. There is no day key and no requirement in marTog to confirm dispensing. The nursing path should surface actual and ordering actors separately. [CLIENT DECISION] Delegation, missed/held, administration windows, late/correction rules, unavailable medication. L2330–2415, L2670–2752.

**Check:** A pharmacy item has been issued. Is the patient chart already marked Given? **Answer:** No. Giving medication is a separate Nursing event tied to a dose.

## Laboratory chain and result ownership

~~~mermaid
stateDiagram-v2
    [*] --> Ordered
    Ordered --> Collected
    Collected --> Received
    Received --> InProcess
    InProcess --> InProcess: labSave draft
    InProcess --> Validated: labValidate
    Validated --> Reported: release via labNext
    Ordered --> Cancelled: OP bill rfProcess
    state "In process" as InProcess
~~~

[OBSERVED] OP G02 billing, IP clinician/nurse orders and manual labCreate feed this state machine. The scan button finds the first Collected sample. Receipt, release and validation require different checks in the target. LAB_PARAMS supplies units/ranges and the UI flags H/L. Validation checks nonempty values. [CLIENT DECISION] Rejected specimen, repeat collection, invalidation/amendments, authorized validators, release and patient access. No v14 handlers define those exception flows. [PROPOSED] Preserve result revision, approval and release lineage and attach by order line ID. L752–766, L2543–2558, L3097–3139.

**Check:** Does Save Draft release results? **Answer:** No. v14 saves values then validates and reports through separate actions.

## Pharmacy dispensing, partial fills and returns

~~~mermaid
flowchart LR
    Rx["OP or IP prescription Pending"] --> Dispense["phDispense: selected batch, then expiry-sorted stock"]
    Dispense --> Full["Dispensed"]
    Dispense --> Partial["Partially dispensed: disappears from demo queue"]
    Partial -.-> Remainder["Proposed fulfill remaining lines under same Rx"]
    Dispense --> Stock["Deduct lot quantities"]
    Dispense --> Bill["Pharmacy bill, or charge to IP account"]
    Bill --> Return["retProcess: sold quantity cap"]
    Return --> DemoStock["Demo restocks lot"]
    Return --> Credit["IP credits running account"]
    Return -.-> Policy["Approved disposition and OP payment reversal"]
~~~

[OBSERVED] Counter sale via wSave has a separate name/payment form. Late invalid lines can leave earlier stock edits in memory. [CLIENT DECISION] Eligibility for counter sale/returns, batch override, expiry month treatment, quarantine and financial refund authority. L3153–3280.

**Check:** Which paper trail explains a decrement of three units? **Answer:** The exact dispense line and batch movement, linked to the prescription line when there is one.

## Billing, holds, reversals and running account

~~~mermaid
flowchart TD
    Direct["OP direct / pending services"] --> Quote["opbCalc and opbPreview"]
    Quote -.-> Hold["opbHold: toast only"]
    Hold -.-> Resume["Resume policy pending"]
    Quote --> Post["opbGenerate: Active bill and payment allocation display"]
    Post --> Part["rfProcess: Partially cancelled"]
    Post --> Full["rfProcess: Cancelled"]
    Part --> Full
    Part --> Refund["Local refund record"]
    Full --> Refund
    Charges["IP charges and credits"] --> Running["ipCalc: gross, insurer, discount, advance, balance"]
    Advance["saveAdvance"] --> Running
    Running --> Interim["ipDoInterim keeps account open"]
    Running --> Final["ipDoFinal: settle/refund and set checklist"]
~~~

[OBSERVED] Demo OP tender includes Cash/UPI/Card and change, charges round to whole rupees, refund sums line net and cancels matching Ordered labs. IP interim stores gross marker, final stores finalized text plus adjustment to advances and does not freeze line values. [PROPOSED] A posted bill, tender and refund have separate linked records. [CLIENT DECISION] Discounts, tax/rounding allocation, hold expiry/ownership, reversal approval, insurer split, post-final correction. L2769–2784, L2862–2883, L2953–2962, L2971–2985, L3045–3091.

**Check:** Can final settlement be derived from a text marker alone? **Answer:** No. Trace charge/credit balances, payment splits and the authorized posted settlement.

## Procurement to pharmacy

~~~mermaid
flowchart LR
    Demand["Reorder level or manual purchase demand"] --> PO["PO Draft / Pending approval"]
    PO --> Reject["PO Rejected: no receipt flow"]
    PO --> Approved["PO Approved"]
    Approved --> GRN["GRN paid + free qty by batch"]
    Direct["Direct GRN"] --> GRN
    GRN --> Progress["PO Partially received / Completed"]
    GRN --> Central["Central Store stock"]
    GRN --> SupplierReturn["Purchase Return: deduct eligible quantity"]
    Request["Pharmacy or departmental indent"] --> Issue["Stock Issue: deduct source, In transit"]
    Central --> Issue
    Issue --> Receipt["Stock Receipt: add to destination"]
    Receipt --> Pharma["Pharmacy batch stock"]
    Pharma --> Dispense["Dispense / counter sale"]
    Dispense --> Return["Dispensed Item Return"]
    Pharma --> StoreReturn["Store Return to Central"]
    Return --> Pharma
    StoreReturn --> Central
    GRN -.-> Exception["Rejected or quarantined receipt policy pending"]
~~~

[OBSERVED] PO approval and purchase return are distinct from supplier invoice/payment. PO collects purchase terms and prices, GRN links invoice text to acknowledged lots, with partial paid quantities applied to PO and free quantities to stock. Stock Issue/Receipt is an internal move with separate store legs. There is no explicit receipt rejection state or supplier money journal. [PROPOSED] Signed movement ledger plus in-transit balance, receipt uniqueness, line-level links and quarantine/disposition. [CLIENT DECISION] Overdelivery, sampling/quality rejection, tax/free units and supplier debit-note accounting. L3292–3486, L3636–3669.

**Check:** Does issuing a stock request put stock on pharmacy shelves? **Answer:** No. It must be issued from the source and acknowledged by the destination.
