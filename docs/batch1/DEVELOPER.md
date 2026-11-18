# Batch 1 developer handoff

Start with [ownership](OWNERSHIP.md) and the [tenancy ADR/ERD](ARCHITECTURE.md). Migration files are ordered SQL in `db/migrations/`, with applied SHA-256 values in `public.his_migrations`. Add a new numbered migration for a change. Never edit an applied migration. Repositories and services should use stable scoped IDs. HR, Finance, clinical operations and Inventory keep ownership of their own work.

## Audit a new table

Create an ordinary persistent `his` business table with a declared primary key and an independent migration owner. At the bottom of its migration, use the shared installer.

```sql
CREATE TABLE his.example_records (
  facility_id text NOT NULL REFERENCES his.facilities,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  label text NOT NULL,
  PRIMARY KEY (facility_id,id)
);
SELECT his.audit_provision('his.example_records', true);
```

Add minimal runtime grants for the business operation separately. Do not grant the runtime role `TRUNCATE`, `TRIGGER`, history writes, ownership, or schema DDL. The installer creates the eight mandatory metadata fields, four supplementary metadata fields, a history table and five triggers across the pair. Existing rows are not restamped. A history failure rolls back the business mutation. Database-local writes use the DB principal and network address if available. An authenticated request uses server-established actor context in a transaction. Keep arbitrary sensitive fields out of application-facing audit views and review snapshot policy for every new table that handles secrets or patient data.

On the explicitly isolated local synthetic profile:

```bash
npm run audit-table -- check batch1-dev
npm run audit-table -- apply batch1-dev
npm run audit-table -- sql his.example_records
npm test
```

Expected check output includes `ok his.departments`. New tables show `missing` and a list of objects. Apply provisions supported targets one transaction per table and reports incompatible types, conflicting triggers, missing keys or privileges as `blocked`. Check and apply return nonzero for blockers. The named local CLI verifies the profile's data directory and does not target the original demo or remote installations. For other environments use the generated SQL line in a reviewed migration. It is never automatic. Partitioned tables, history tables and native append-only event ledgers require separate treatment. The CI test checks coverage on an actual migrated PostgreSQL. A privileged DDL event trigger would widen permissions and make upgrades harder to reason about, so this design uses a migration call plus the compliance test.

## Register a feature and enforce it

Register the stable action key and display label in `server/features.ts`. For example, `ip.patient-chart.view` appears as **IP Management → Patient Chart → View**. The connected Role Master consumes the manifest returned by `GET /api/v1/admin/access`. Assign a supported key to a role through the scoped API. No new grant is inserted by a manifest edit. Labels can be renamed without changing authorization. Use separate keys for operations such as approve or delete if those actions genuinely differ.

Pass the same key into the existing route-level staff guard. Derive facility from the verified session and use SQL filters/composite keys for reads and writes. Do not pass an arbitrary body permission to the guard. Keep the route change with denial, grant, revocation, cross-facility, and audit tests. Mutations must use `Database.transaction` for authenticated actor, IP and request correlation.

IT Admin has a specific delegation rule for the synthetic Patient Chart capability and can delegate other registered actions it holds, except the protected Administration authority keys. Hospital templates remain immutable and existing assignments stay in place. The demonstration route returns a capability flag only. A real developer feature needs a domain-specific decision about which administrator may delegate it.

## APIs and ownership

Swagger JSON is served at `/api/v1/openapi.json` when a development instance is running. Route bodies use TypeBox. Existing error envelopes include a request ID. The current version uses authenticated cookie sessions and reads effective grants on each request.

| Route under `/api/v1` | Contract and ownership |
| --- | --- |
| `/me` | Verified staff ID, facility and effective action keys. |
| `/admin/service-centers`, `/admin/departments` | Existing list/create/edit/status paths, same scope/revision contracts. Existing codes preserved, new or changed codes must pass v16 validation. |
| `GET /admin/access` | Registered modules/features/actions, local roles, protected templates and existing staff identities. |
| `POST /admin/access/roles`, `POST /admin/access/roles/:id` | Create or update scoped role and permissions. Edits include revision. Toggling active affects live sessions. |
| `POST /admin/access/mapping` | Idempotent assignment or removal for an existing local staff ID and custom role. |
| `GET /admin/audit` | Facility-scoped approved projections with source/action filters. Returns up to 50 events and a three-field keyset cursor. Patient snapshots and SOAP text are excluded. |
| `GET/POST /admin/configuration/settings` | Facility display name and validated follow-up days. Time zone is read-only. |
| `GET/POST /admin/configuration/visits`, `/soap` | Facility-specific manual visit definitions/display overrides and scoped templates. Preserves built-ins and existing tariffs. |
| `GET /admin/configuration/references` | Minimal departments and consultant IDs/labels used in approved editors. |
| `GET/POST /admin/configuration/schedule`, `POST /admin/configuration/schedule/day` | Weekly availability configuration and explicit publish/leave/reopen on dated roster. Existing days and active bookings are protected. |
| `GET /ip/patient-chart/capability` | Synthetic default-deny integration example. No patient records. |

For owner checks, open the isolated preview on port 4177. If stopped, start with `npm run batch1:preview` from the repository. On this workspace it copies the stopped earlier synthetic profile on first use, verifies the data directory, applies migrations only to `batch1-dev`, and never reseeds it. Use the existing synthetic IT Admin login for this profile. Keep personal or production data out of all local examples. Run the full tests with `npm test`; to capture both reference sizes set `HIS_BATCH1_EVIDENCE_DIR="$PWD/docs/evidence/batch1"` before the test run. Use `node bench/audit-table.mjs` for comparable PostgreSQL timings.
