# Slice 1 owner briefing

## At the reception desk

Nila Synthetic shares a mobile number with a family member. The receptionist verifies identity and uses mobile search as a hint. Select General Medicine and Dr. Neha Demo, enter synthetic details, then register. Note the UHID and Waiting token. Print opens the slip preview. The OP Billing handoff shows an estimated amount as Unposted.

Refresh, then search the UHID. In another browser profile sign in as the second Main Campus receptionist and find the patient by mobile, then the token under Token Queue. Try the same UHID search using the Branch receptionist. It returns no patient in that scope. A Queue Observer can read the queue and lacks Create and Search permissions.

See the [startup instructions](../../README.md), [desktop evidence](../evidence/slice-1/README.md), and [v14 visual reference](../evidence/v14-op.png).

~~~mermaid
sequenceDiagram
    actor Desk as OP Receptionist
    participant UI as v14-compatible registration UI
    participant API as Fastify
    participant DB as Local PostgreSQL
    actor Desk2 as Second receptionist
    Desk->>UI: Complete synthetic registration
    UI->>API: POST with registration key
    API->>DB: Verify session and staff grants
    API->>DB: BEGIN and claim command key
    API->>DB: Lock and validate department and consultant
    API->>DB: Insert patient, encounter, visit, token, audit
    API->>DB: Link command to token and COMMIT
    API-->>UI: 201, UHID and token
    UI-->>Desk: Confirmation and slip preview
    Desk2->>API: Sign in separately and search UHID
    API->>DB: Query staff facility scope
    DB-->>API: Same patient
    API-->>Desk2: 200 with patient summary
~~~

| Design choice | What the owner should explain |
|---|---|
| Staff cookie backed by a hashed session | Each request looks up the active employee, role and facility. A UI button carries no authority. Revoked access is effective on the next request. Synthetic staff issue actual local sessions. |
| Patient, encounter, visit and token each have an ID | The patient is the person. The encounter is the care context. The visit is the OP record. The token is an operational queue entry. Real results, charges and orders can later link to the exact encounter or line. Composite foreign keys protect facility links. |
| Check and lock roster in transaction | Forms can become stale. A narrow SQL function locks active department and consultant rows while the registration commits, without granting master-edit rights to the runtime. Slot capacity belongs to Slice 2. |
| Atomic unique claim for replay | A connection can drop after COMMIT. Same employee, key and body returns the original patient and token. Reusing a key with different data returns 409. Audit failure rolls the whole command back. DB sequences can have gaps. |
| SQL in repositories | Services use domain concepts and typed results. Repositories and migrations own physical names. A legacy adapter or a controlled rename does not need a browser change. |
| Bounded reads, minimized browser state | Patient rows stay in browser memory. An opaque retry key survives normal reload. The UI marks unposted charges and unavailable integrations honestly. |

## Sample API and database operations

Discover request and response bodies at GET /api/v1/openapi.json. New registration returns 201, replay returns 200 with Idempotency-Replayed: true. Use the same key and exact form for a retry.

~~~js
// Run from the package root using Node 24, with npm run local on port 4173.
const { readFile } = await import('node:fs/promises');
const { staff } = JSON.parse(await readFile('../work/lifehis-slice1/local/credentials.json', 'utf8'));
const login = 'reception.one@lifehis.test';
const origin = 'http://127.0.0.1:4173';
const auth = await fetch(origin + '/api/v1/auth/sign-in', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ login, password: staff[login] }),
});
if (!auth.ok) throw Error('Sign-in failed');
const cookie = auth.headers.getSetCookie()[0].split(';')[0];
const body = {
  firstName:'Nila', lastName:'Exercise', mobile:'0000000042', age:38, sex:'Female',
  address:'', category:'General', departmentId:'D01', consultantId:'DR02', visitMode:'Walk-in',
};
const post = key => fetch(origin + '/api/v1/patients/registrations', {
  method:'POST', headers:{cookie,'content-type':'application/json','idempotency-key':key},
  body:JSON.stringify(body),
});
const key = crypto.randomUUID();
const initial = await post(key);
const retry = await post(key);
const result = await initial.json();
const replay = await retry.json();
console.log({initial:initial.status,retry:retry.status,uhid:result.patient?.uhid,token:result.token?.code,
  singleCommand:initial.ok && retry.ok && result.patient?.id === replay.patient?.id});
~~~

Run this diagnostic against the synthetic PostgreSQL using the runtime role. Bind $1 to the returned UHID and $2 to MAIN. Verify the recorded actor.

~~~sql
SELECT p.uhid, e.id AS encounter_id, v.id AS visit_id, t.code AS token, a.actor_id
FROM his.patients p
JOIN his.encounters e ON (e.facility_id,e.patient_id) = (p.facility_id,p.id)
JOIN his.op_visits v ON (v.facility_id,v.encounter_id) = (e.facility_id,e.id)
JOIN his.op_tokens t ON (t.facility_id,t.visit_id) = (v.facility_id,v.id)
JOIN his.audit_events a ON (a.facility_id,a.resource_id) = (p.facility_id,p.id)
WHERE p.uhid = $1 AND p.facility_id = $2;
~~~

## Debug it at the desk

- Start with GET /api/v1/me, scope and role. Use the request ID for server evidence. The logs exclude raw demographics and credentials.
- If a provider became inactive after the form loaded, expect 409 CONSULTANT_UNAVAILABLE. Reload registration options and select an active consultant.
- After an uncertain failure, keep the same tab and retry the exact form. If data changed, verify the earlier submission actually committed or failed before selecting a fresh operation.
- Use the [test and baseline evidence](../evidence/slice-1/README.md) to reproduce. If physical names change, follow the [legacy integration plan](../legacy-integration-plan.md).

**Comprehension checks**

1. Can a sibling share the same phone? **Answer:** Yes. The key deduplicates one submission, while the phone is a lookup hint.
2. What stops a form from writing to a consultant just deactivated? **Answer:** The transaction rechecks and locks the roster under the facility scope.
3. How do you prove safety after an HTTP response disappears? **Answer:** Retry with the same key and form, receive the same IDs, and verify one token and audit row.
