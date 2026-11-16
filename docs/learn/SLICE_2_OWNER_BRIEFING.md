# Slice 2 owner briefing

## From appointment to queue

Asha Fixture already has a UHID. She books Dr. Arun Demo's 09:00 slot for a synthetic OP visit. The schedule says the doctor is available. The slot is one dated place on that schedule. Booking claims the slot and records Asha's plan to attend. At reception on the appointment date, check-in records that care can begin, creates the OP visit and issues a Waiting token. The token shows Asha's place in the doctor's operational queue. It can move without changing Asha's UHID, appointment or visit.

*Manglish.* UHID patientinte permanent ID aanu. Appointment oru slot reserve cheyyum. Patient vannu check-in cheyyumbol encounter, OP visit, token moonnum ore transaction-il save aakum.

~~~mermaid
flowchart LR
  Patient["Patient with UHID"] --> Appt["Appointment"]
  Roster["Doctor's availability for a date"] --> Slot["09:00 slot"]
  Slot --> Appt
  Appt --> Arrival["Reception checks patient in"]
  Arrival --> Encounter["Encounter · care episode"]
  Encounter --> OP["OP visit · outpatient record"]
  OP --> Token["Queue token · waiting turn"]
~~~

## Two desks see the same slot

Both desks can display the same 09:00 slot from earlier reads. Only PostgreSQL can confirm a successful reservation. It checks a unique index covering live bookings for the same facility and slot. A cancelled appointment stays in history and releases the claim.

~~~mermaid
sequenceDiagram
  participant A as Reception A
  participant B as Reception B
  participant API as Fastify
  participant DB as PostgreSQL
  A->>API: Book 09:00 for Asha with key A
  B->>API: Book 09:00 for Ravi with key B
  API->>DB: Validate scopes and try both inserts
  DB-->>API: One commit and one uniqueness conflict
  API-->>A: 201 Created if A won
  API-->>B: 409 SLOT_TAKEN if B lost
  B->>API: Refresh schedule and choose another slot
~~~

A booking retry uses the same `Idempotency-Key` with the same patient and slot. The key is scoped to authenticated staff and facility. A retry returns the same appointment ID and its current status. Using the key for a different request receives `409 IDEMPOTENCY_CONFLICT`. The browser keeps the pending key during an in-page retry. After a reload or uncertain cancellation, refresh the day's list to find the existing appointment.

*Manglish.* Screen-il “Available” kandathu pazhaya snapshot aavam. Randu booking vannal DB orennam mathram accept cheyyum. 409 vannal refresh cheythu vere slot choose cheyyuka.

## Check-in and token changes

Check-in uses the appointment ID as the retry identity. Fastify resolves the current staff and facility from the session, then PostgreSQL locks that appointment row. The transaction validates the date and roster, writes the encounter, visit, token and event, and updates the appointment status. A failure rolls those writes back. A second caller waits for the lock, sees `Checked-in`, and reads the same committed IDs. The test forces an event-write error and verifies the appointment remains Booked with zero linked rows.

~~~mermaid
stateDiagram-v2
  [*] --> Booked: Reserve slot
  Booked --> Cancelled: Cancel and release slot
  Booked --> CheckedIn: Commit encounter, visit and Waiting token
  CheckedIn --> CheckedIn: Retry reads committed IDs
~~~

Select a consultant's queue to use **Call next**, **Call**, **Skip** and **Done**. **Skip** moves a Waiting token to the back. **Call next** uses the first Waiting token seen by the desk. The API checks that token and its revision again. One token per consultant/day may be Called through the service. **Done** is explicit and records operational queue completion. Clinical documentation and discharge are outside this workflow.

*Manglish.* Response poyaal veendum check-in cheyyam. Same encounter, visit, token IDs thirichu kittum. Queue stale aanel refresh cheythu status nokkuka.

## API and read-only SQL

Use the local staff cookie with these examples. Values in angle brackets stand for IDs returned by the API.

~~~http
GET /api/v1/op/schedule?day=<facility-date>
POST /api/v1/op/appointments
Idempotency-Key: <new UUID>

{"patientId":"<patient UUID>","slotId":"<slot UUID>"}
~~~

The first successful response is HTTP 201 with the saved `appointment` and `replayed:false`. An exact idempotent replay is HTTP 200 with `replayed:true`. After `POST /api/v1/op/appointments/<appointment UUID>/check-in`, compare `encounterId`, `visitId`, `tokenId` and `code` across responses. Two receptionists in the same facility can safely retry check-in. A branch staff ID grants access only to that branch. A Main Campus queue observer can view and print tokens.

~~~sql
SELECT a.status AS appointment_status, e.id AS encounter_id,
       v.id AS visit_id, t.code AS token_code, t.status AS token_status
FROM his.appointments a
LEFT JOIN his.encounters e
  ON (e.facility_id,e.appointment_id)=(a.facility_id,a.id)
LEFT JOIN his.op_visits v
  ON (v.facility_id,v.encounter_id)=(e.facility_id,e.id)
LEFT JOIN his.op_tokens t
  ON (t.facility_id,t.visit_id)=(v.facility_id,v.id)
WHERE a.facility_id='MAIN' AND a.id='<appointment UUID>';
~~~

## Practical exercise

1. Run `npm run local`. Open `http://127.0.0.1:4173/#op` in two independent Chrome profiles. Use the generated fixture credentials for `reception.one@lifehis.test` and `reception.two@lifehis.test`.
2. On the current facility date, pick the same available consultant/time in both windows. Find Asha in one and Ravi in the other. Book both. One desk should show a successful booking and the other a slot conflict.
3. Refresh both windows, open browser DevTools **Network**, and check in the same booking from both desks. Compare the four fields above after reloading and using **View check-in**. Use the token slip and verify that the queue shows the same code.
4. Select the consultant in **Token Queue**. Call the token in one window and attempt a stale action in the other. Refresh, mark it **Done**, and confirm that no second token was issued.
5. For an automated reproduction, run `npm run build`, then `node --test tests/scheduling.test.mjs tests/scheduling-browser.test.mjs tests/scheduling-migration.test.mjs`. Run `node bench/scheduling.mjs > ../work/slice-2-run.json` for the separate local measurement. Read both driver timing and the SQL plan. The driver counter sums whole call durations and can include overlapping queries. The EXPLAIN result is one SQL execution on a warm, tiny fixture. [Measured evidence](../evidence/slice-2/README.md)

Three questions to answer before handing off the desk

- Why can two screens show an available slot when only one booking can commit?
- Which database writes disappear after the forced event error, and what does a repeated successful check-in return?
- Why do the per-statement SQL plan and full API latency report different times?
