# Slice 1 in one registration

Priya Synthetic comes to Main Campus with a phone number she shares with her brother. Reception confirms the person, selects a consultant, and submits the form once. The dates, identifiers and amounts used in this exercise are synthetic.

~~~mermaid
flowchart LR
    person["UHID: who is the patient?"] --> encounter["Encounter: which care context?"]
    encounter --> visit["OP visit: what outpatient visit was opened?"]
    visit --> token["Queue token: which waiting entry can staff call?"]
~~~

**Manglish:** UHID patientinte ID aanu. Encounter ee care context aanu. OP visit outpatient visit aanu. Token queue-ilulla entry aanu.

## Request, commit and retry

The browser sends POST /api/v1/patients/registrations with a UUID in the Idempotency-Key header. The body includes name, mobile, age, sex, department, consultant and visit label. The staff session supplies facility scope. The browser keeps the scope assertion with the signed-in UI so a stale tab cannot write as a replaced session.

~~~json
{
  "firstName": "Priya",
  "lastName": "Synthetic",
  "mobile": "0000000042",
  "age": 32,
  "sex": "Female",
  "address": "",
  "category": "General",
  "departmentId": "D02",
  "consultantId": "DR01",
  "visitMode": "Walk-in"
}
~~~

A successful create returns **201** with the patient summary including UHID, encounterId, visitId, token id/code/day/status, and consultant summary. Same staff, facility, key and normalized data return **200** with the same IDs. A changed payload on that key returns **409**.

~~~mermaid
flowchart TD
    request["Registration request and retry key"] --> scope["Verify session, role and facility"]
    scope --> claim{"Claim current operator’s key"}
    claim -->|"New key"| writes["Write patient, encounter, visit, token, audit"]
    writes -->|"Success"| commit["COMMIT and return 201"]
    writes -->|"Failure"| rollback["ROLLBACK and allow retry"]
    claim -->|"Same submitted details"| replay["Return prior patient and token with 200"]
    claim -->|"Different submitted details"| conflict["Reject with 409"]
~~~

**Manglish:** Network reply poyaal athe key, athe details vechu retry cheyyuka. Audit ezhuthaan pattiyillel muzhuvan transaction rollback aakum.

A second Main Campus receptionist can find Priya because both sessions have authorized Main Campus scope. Searching from Branch looks only at Branch, even if both facilities have the same phone number. The Queue Observer can view permitted slips and has no Create or patient search authority.

## What PostgreSQL did for mobile lookup

~~~mermaid
flowchart LR
    control["Without candidate index"] --> scan["Read many rows and apply facility/mobile filters"]
    treatment["With candidate B-tree index"] --> narrow["Find phone entries quickly and apply the same facility rule"]
    scan --> result["Same ordered and bounded results"]
    narrow --> result
~~~

A shared number can return several candidates. The API sorts by UHID, returns up to eight, and reports when more matches exist. The experiment changed the index only, held dataset and requests constant within each pair, and measured both faster reads and the cost added to inserts. Check the scan node, actual rows, shared buffers and registration p95 before deciding which index to keep. [Matched measurements](../evidence/slice-1-acceptance/README.md)

**Manglish:** Index vechaal search vegam aakam. Puthiya registration ezhuthumbol indexum update aakanam. Randum measure cheyyanam.

## Five-minute exercise

1. Start the app using the [local instructions](../../README.md). Sign in as reception.one, register Priya using the example, and record the UHID and token. Print only the chosen row’s slip preview.
2. Reload and search by UHID. Sign in from an independent browser profile with reception.two, search by mobile, and open the token queue. Try the same UHID with the Branch account. It should show no match.
3. Use the code in the [API exercise](SLICE_1_OWNER_BRIEFING.md#sample-api-and-database-operations) to submit once and replay the same key. Verify 201 then 200 and the same UHID and token. The automated test simulates a lost 201 after commit and an audit failure before commit.
4. Open the comparison report. Find the candidate index and identify the scan, shared buffers, write p95, and index size. [Acceptance evidence](../evidence/slice-1-acceptance/README.md)
