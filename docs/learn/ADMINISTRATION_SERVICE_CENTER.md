# Owner briefing · Service Center Master

A Service Center is an operational point or service location within a facility. Main Campus can have **Main OPD Counter**, **Central Laboratory** and **Imaging Annex**. Cardiology is a department. Its Service Center can be the Cardiac Sciences Block. More than one department can use the same center. A service can also record its own mapped center. The IT Admin maintains this configuration because a change can affect where staff route services and which references remain usable.

*Manglish.* Service Center ennathu hospital-inte ullile oru counter allenkil service location aanu. Department team aanu. Department inte service center evide ennu mapping parayum.

| Field | Example and meaning |
|---|---|
| Code | `SC-IMG`, a short unique code in that facility. Case is normalized. |
| Service center name | Imaging Annex. This is the name staff see. |
| Type | Diagnostic. The other source choices are Billing counter, Clinical and Pharmacy. |
| Location | First floor, Block D. This is a description staff can recognize. |
| Active | Enabled for active references. Deactivation preserves the row and the history. |

~~~mermaid
flowchart LR
  Staff["IT Admin in Main Campus"] --> UI["Service Center form"]
  UI --> API["Fastify checks session and permission"]
  API --> TX["PostgreSQL transaction"]
  TX --> Center["his.service_centers · current state"]
  Center --> History["audit.z_service_centers · history"]
  Department["Department · future editor"] --> Center
  Service["Service · existing catalog"] --> Center
~~~

When the IT Admin changes Imaging Annex from Ground floor to First floor, Fastify authenticates the session and sends the write to PostgreSQL on one pooled connection. The update locks the target row and checks its revision. PostgreSQL stamps last-update metadata, then adds a history row containing both locations. Commit makes both writes visible together. If history fails, rollback leaves the original location. A second user can refresh or search to see the result.

In the browser’s Network panel, search calls `GET /api/v1/admin/service-centers?q=SC-IMG`. Add sends a JSON body such as `{"code":"SC-IMG","name":"Imaging Annex","type":"Diagnostic","location":"Ground floor","active":true}` to the same path with POST. The edit request includes the revision of the row you opened. If another session saved first, the stale edit receives HTTP 409 and the list refreshes.

*Manglish.* Save cheyyumbol current row-um audit row-um ore transaction-il aanu. Audit insert fail aayaal location maattam rollback aakum.

| Metadata | What it tells you |
|---|---|
| `created_user`, `created_user_id` | Display name and stable staff key of who created it. A permitted direct SQL writer has a database-login name and no hospital staff ID. |
| `created_date`, `created_time`, `created_at` | UTC date and time for reporting, plus the original canonical timestamp. |
| `created_ip` | Actual HTTP peer for the API, or PostgreSQL connection address for a direct write. |
| `updated_by_name`, `updated_user_id` | Same identity fields for the last committed update. |
| `updated_date`, `updated_time`, `updated_at` | UTC date, UTC time, and canonical timestamp of the last change. |
| `updated_ip` | Network peer for that change. A local database socket can leave it null. |

The history table adds operation, record key, old/new values, actor and facility, peer provenance, request UUID, database principal, transaction ID and event time. For existing rows, unavailable historical data stays null. Active department and service references block deactivation. The database checks the rule even when a permitted support engineer uses SQL.

## Reproduce it locally

From the repo root with the workspace dependencies installed, run:

~~~sh
HIS_LOCAL_PROFILE=administration PORT=4174 npm run local
~~~

Open `http://127.0.0.1:4174/#admin`. The launcher prints the protected credential-file path. Sign in as `it.admin@lifehis.test`. Create `SC-IMG`, **Imaging Annex**, **Diagnostic**, **Ground floor**. Use a separate browser profile for `it.reviewer@lifehis.test` to search for the new code, edit the location and check that the first session can see it after searching again. Try a duplicate like `sc-img`, then deactivate and reactivate the unused record. Reception login should show an access denial.

For a read-only database connection specifically to the Administration profile, use these SQL statements. The old CEO SQL tab points to its Slice 1 database.

~~~sql
SELECT code, location, created_user, created_at, updated_by_name, updated_at
FROM his.service_centers WHERE facility_id='MAIN' AND code='SC-IMG';

SELECT operation, prior->>'location' AS old_location, after->>'location' AS new_location,
       actor_name, provenance, request_id, transaction_id
FROM audit.z_service_centers
WHERE facility_id='MAIN'
  AND record_id->>'id'=(SELECT id::text FROM his.service_centers WHERE facility_id='MAIN' AND code='SC-IMG')
ORDER BY event_id;
~~~

Run the controlled exercises with `npm run build` and `node --test tests/administration.test.mjs tests/administration-browser.test.mjs`. The integration test demonstrates rejected dependency changes, direct support attribution, and complete rollback when audit capture fails.

1. Why can the code be reused at Branch but rejected as a duplicate in Main Campus?
2. Why does editing the location change the update fields but preserve the creation fields?
3. What data would you inspect to distinguish a support SQL update from an IT Admin edit?
