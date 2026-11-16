# LIFE HIS for the owner

## One-page system map

[OBSERVED] First identify the patient. Then ask which appointment, OP visit or admission the staff member is working on. After that, follow the order, the actual work and the money separately.

~~~mermaid
flowchart LR
    Patient["Patient / UHID"] --> OP["OP appointment, visit and token"]
    Patient --> IP["IP admission and bed"]
    OP --> C["Doctor Workbench: consultation and orders"]
    IP --> C
    IP --> N["Nursing: notes, vitals, doses and transfers"]
    C --> L["LIS: specimen and result"]
    C --> P["Pharmacy: dispense and return"]
    C --> B["Billing: charges, receipts and reversals"]
    N --> L
    N --> P
    N --> B
    P --> B
    S["Purchase and Stores: PO, GRN, lot and movement"] --> P
    B -->|"IP clearance"| IP
    A["Administration: staff, roles, schedules, masters and rates"] --> OP
    A --> B
    OP --> D["Dashboard"]
    IP --> D
    L --> D
~~~

**Translation for the desk.** UHID identifies a person (patient aaranu?). Visit or admission identifies the episode (innu ethinu vannu or which IP stay?). The appointment reserves a time. The token tells staff whose turn it is. The encounter is the clinical context. A service order requests work. A specimen/result records what was handled. A charge records who owes what. A prescription requests medicine, a dispense fulfills part or all of it, and a stock movement records the affected lot. A supplier invoice requests payment, a GRN acknowledges goods, and payment settles money.

**Reproduce locally.** From this package root, run the command below. Open http://127.0.0.1:8765/LIFE-HIS-Flash%20%289%29.html#dashboard in a fresh separate browser profile. Work only with seeded or made-up values. Admin → Reset demo data restores the demo for this origin. The source uses 14 Nov 2026 in appointment and MAR contexts even if your computer has a different date. Exercises are source-derived. The setup, 12 route and 53 feature smoke checks, and registration exercise were run in Chrome. Unexecuted journeys below are [UNVERIFIED] as full browser sequences.

~~~sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory reference
~~~

Start with the [integrated workflows](../END_TO_END_WORKFLOWS.md) and [Chrome captures](../evidence/README.md). The handler names in each unit can be searched in the unmodified HTML. Reproduce machine checks using the [evidence commands](../evidence/README.md).

## Unit 1. Dashboard, OP and Administration

**Scenario.** Reception adds a new synthetic patient. A consultant needs a queued visit. The cashier needs the right visit tariff.

1. Select Dashboard → New registration. Enter ModeOne Demo, age 35, and 9000000000. Leave Cardiology and the default consultant, then select Register & generate token. Record UHID and the token. Refresh and check Token Queue and global search.
2. Open OP Appointments. Select a visible available doctor/date/slot and a seeded patient with no active booking for that doctor/day. Compare the appointment with the queue before and after the matching-day check-in. Do not pick the just-registered patient unless testing duplicate handling deliberately.
3. Open Walk-In and pick a seeded returning patient. Inspect the auto visit classification and quote. In Administration review Follow-up Duration Config, Services & Tariff Master and OPD Scheduling Master. Then check Dashboard counts and distinguish actual array-derived numbers from static graphs.

**Debug.** Inspect registerPatient (L1403), apptBookSel/apptCheckin (L1487–1508), and autoVisitType/wiSave (L1561–1674). Compare DB.patients, appointments, opVisits, queue and opBills using the synthetic browser only.

1. Does a UHID change at each visit? **Answer:** It identifies the person across visits.
2. What creates a token for an ordinary booked appointment? **Answer:** Its check-in. Registration and same-day Walk-In have their own token paths.
3. Did registration post the displayed fee? **Answer:** No. The registration browser test measured no change in OP bill count. Walk-In has a consultation-bill write.

## Unit 2. Doctor Workbench into OP Billing and Pharmacy

**Scenario.** The same OP consult orders a lab test and a medicine. The two receiving desks have different jobs.

1. Open Doctor Workbench → OP Consultation, select consultant and a Waiting token in Queued. If that consultant already has In consult, finish the seeded consultation first or select a different eligible consultant. Use Start Consultation.
2. Add dummy SOAP text and one diagnosis or vital reading, one G02 lab service, and one formulary item in e-Prescription. End the consultation. Reopen the completed token and inspect Previous Orders, including fulfillment and billing columns.
3. In OP Billing open Doctor Ordered Pending Services. Select the exact order, review it and post only in the fixture. In Laboratory locate the new sample for that service. In Pharmacy → OP Dispensing Queue find the other branch, the Rx. Try applying an Order Set into a draft separately and observe that signing is the handoff.

**Debug.** Trace consultRec key and wbStart/wbSubmitOP (L1998, L2164, L2186), pushRx, recordVisit and opbGenerate (L2871). Compare order number, Rx number and sample, not patient name alone.

1. Does adding to a draft send work? **Answer:** No. OP signing publishes orders and prescriptions.
2. In this demo, which OP event creates the lab sample for a doctor's service? **Answer:** Posting the G02 line in OP Billing.
3. Why does patient + service fail as a cross-desk identifier? **Answer:** The patient can have the same test on different orders. Use the exact source line.

## Unit 3. IP, Nursing Station, transfer and discharge

**Scenario.** Reception admits a patient, the ward moves them, Finance settles, and housekeeping releases a bed.

1. Use IP Management → Admission. Pick an eligible synthetic patient not currently admitted, enter a dummy provisional diagnosis, select a Vacant bed and admit. Note IP no. and location. Use Bed Board and IP Billing to compare bed status and initial room/admission charges.
2. In Nursing Station choose the correct ward/admission. Request a transfer to a Vacant bed. In Bed Transfer choose the Pending request and either cancel or confirm. Compare both beds and the retained transfer document. In another fresh fixture, use the direct Bed Board transfer and compare its trace.
3. In IP Billing review running categories and collect a synthetic advance if needed. Preview/generate interim, then settle via final. In IP Management → Inpatient Discharge review summary/checklist. Only in a fresh disposable fixture review final settlement, tick the remaining sample checks and discharge. Compare Nursing census and Bed Board. Release the Cleaning bed in Bed Board.

**Debug.** Follow admit (L1820), doTransfer (L1875), btSave/btConfirm/btCancel (L2706–2738), ipDoFinal (L3086) and discharge (L1910). Match admission IP no. and active source/target bed. Inspect why a zero quantity marker does not charge rent.

1. Does Reserved mean the patient is in the target bed? **Answer:** No. Confirmation changes the assignment.
2. What must an interim bill preserve? **Answer:** Its as-of snapshot while the running account continues. The demo only records a gross/time marker.
3. Is discharge equivalent to hiding the active admission? **Answer:** Production also retains the stay, ledger, care record and bed history. The demo removes the admission row.

## Unit 4. Nursing orders, IP consultant and MAR

**Scenario.** A ward patient needs a lab service and a medication order, plus a charted dose.

1. In Doctor Workbench → IP Consultation choose an admitted patient and review the doctor selector. Add a G02 service and practice signing in an isolated fixture. Check IP Billing and LIS for the handoff.
2. In Nursing Workbench select same admission. Open Nursing order and save a dummy instruction. Add a Service order and a Medication order, using displayed ordering doctor. Submit separately or together. Trace service to IP Billing/LIS, medication to Pharmacy IP Dispensing Queue, both to Previous Orders.
3. On MAR use seeded IP-26-5866 or the new fixture's recognized schedule. Click one Due slot through Given and Held, then back to Due. Compare chart and dispense status. This demonstrates the demo UI, not a clinical administration protocol.

**Debug.** Follow nwPlaceSvc, nwPlaceMed, nwSubmit (L2390–2415), nwMar and marTog (L2741–2752). Look for admission, physician, Rx line and dose slot, and compare actor fields.

1. Does submitting a nursing medication order issue stock? **Answer:** It creates a prescription/indent. Dispensing is a separate pharmacy event.
2. What three people can be distinct in one clinical action? **Answer:** The author, ordering clinician and approving clinician.
3. Why include date in the dose key? **Answer:** Separate days can share the same dose time and Rx line. A chart event needs a dated instance.

## Unit 5. Laboratory and OP reversal

**Scenario.** A technician receives and validates a sample, and the billing desk corrects a different bill.

1. In Laboratory start with an Ordered G02 fixture or create a new walk-in test. Use Collect sample, Receive in lab and Start processing before Enter results.
2. Enter synthetic numeric values, Save draft, then Validate & sign and Release report under the default demo admin. Check status after each step. Browse a released report from the worklist and consult its linked history if available.
3. In a fresh fixture open OP Billing → Bill Cancellation / Refund. Review full vs selected line and compare any Ordered sample statuses with the original list. The supplied automated probe stages two same-test samples to demonstrate the loose link. Review Hold bill in a separate draft. It only displays a message.

**Debug.** Locate LAB_FLOW and LAB_PARAMS, labNext/labSave/labValidate, then rfProcess (L2953). Compare bill and order line, specimen, status and result revision. The Scan and sent-to-recipient claims are demo behavior.

1. Is Saved Draft a reported result? **Answer:** No. Validation and release are separate.
2. Does partial refund change the original receipt amount? **Answer:** Production records a separate reversal and refund linked to original lines. V14 marks lines and accumulates refunded amount locally.
3. Who should be permitted to approve a result? **Answer:** The authorized lab validator under client policy. The demo models separate Edit and Approve flags.

## Unit 6. Pharmacy and running account

**Scenario.** A prescription cannot be filled completely. The pharmacist must account for units, price and an eventual return.

1. Open Pharmacy → OP Dispensing Queue. Select seeded RX-26-30418 if still pending. Compare available lots and visible expiry, set one positive quantity below the total request and zero the others, then Dispense & save bill.
2. Look for that Rx in the Pending queue and the issued item in Inventory → Item Current Stock Report. Locate the generated bill under Dispensed Item Return, return at most the sold quantity in a fresh fixture, compare lot change.
3. Compare IP Dispensing Queue → Issue to IP account and a related return. Open IP Billing for the exact admission and compare pharmacy charge or credit. Issue on Demand is the separate counter-sale screen.

**Debug.** Follow phQueue, dispenseFrom, phDispense and retProcess (L3159–3280). Compare stock before/after and paid amount. Trace prescription line → dispense line → lot → charge and return.

1. Can partial be inferred from the last bill alone? **Answer:** No. Total earlier installments by exact line and compare prescribed quantity.
2. Does expiry-sorted display exclude expired stock? **Answer:** No. The demo sorts positive batches without a reliable eligibility check on dispense.
3. Why post dispense, stock and charge in one transaction? **Answer:** A failure cannot leave a bill without units or missing inventory after a sale.

## Unit 7. Purchase, stores and reconciliation

**Scenario.** Central Store buys, receives, sends stock to Pharmacy, and reconciles a return.

1. In Purchase open Purchase Order (PO) Create → Create New PO. Use a seeded vendor/item/central store, save Draft or submit for approval, and approve in View Created Purchase Orders. Compare PO Creation with ROL selection, which is a separate entry path.
2. Use Direct GRN & Convert PO to GRN → Against PO. Set a unique dummy invoice reference, lot code, future expiry and partial paid quantity. Save GRN & update stock. Check Partially received and lot in the stock report. Receive the remainder under another invoice, compare generated GRN and PO progress.
3. Raise a Pharmacy Stock Request (or use a seeded request). Inventory → Stock Issue posts to In transit and reduces Central. Stock Receipt acknowledges destination, then compare the exact lot in each store. Review Stock Return and Purchase Return as separate corrections. Replay behavior can be observed with the automated probe.

**Debug.** Follow poApprove, grnSave and rcpSave (L3337, L3444–3454, L3660). Match PO line to GRN line, request line to issue line, issue to receipt, and stock movements to a lot.

1. Is the supplier invoice the GRN? **Answer:** It is a referenced financial document; GRN records what physically arrived.
2. Do free units satisfy the paid-quantity balance in v14? **Answer:** No. They count toward lot stock, while only paid quantities increase the PO receipt counter.
3. What should happen if Stock Receipt is submitted twice? **Answer:** Same committed receipt returned or a clear already-received response. Units must only move once.

## How to debug a Mode 2 slice

Capture the route, action, request correlation ID and synthetic business identifiers. Verify user and record scope, expected version, typed command payload and response. Trace in the repository from stable FKs through audit and idempotency. Inspect affected rows inside PostgreSQL integration tests, reproduce after reload and in a second authenticated context. Use the measurement plan for reported latency. The engineering tradeoff to explain is why a few brief locks and a unique constraint are worth the cost when two desks could claim one bed or stock lot.

Mode 2 owner briefings will provide one Mermaid diagram, exact commands/exit codes, failed cases and performance evidence for each completed slice. [Plan](../PLAN.md)
