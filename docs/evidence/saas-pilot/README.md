# Multi-hospital SaaS integration pilot

**19 November 2026 · Synthetic engineering pilot.** The owner selected database per customer for this experiment. Batch 1 acceptance and production architecture approval remain pending. Base Git commit `26c5691`. The separate `pilot/multi-hospital-saas` worktree carries forward the existing local Audit Log and tester-preview work in `b84b5d7`. The original worktree, its uncommitted changes, and its LAN deployment remain available.

[Owner walkthrough and diagram](../../learn/SAAS_PILOT_OWNER.md) · [CEO and ZoeTicket notes](HANDOFF.md) · [Full test transcript](test-run.txt)

## Implementation and permissions

| Component | Implementation |
| --- | --- |
| Tenant directory | Immutable startup configuration maps stable customer UUIDs to an expected database name, expected restricted login, connection information, and enabled state. Its staff routing entries map an exact normalized login to one customer. It holds no patient or clinical settings. |
| Authentication | The login mapping identifies where to verify the password. The existing LIFE HIS AuthService verifies it against that hospital’s staff identity table before starting a session. Pilot cookies contain the opaque session token and a server-signed customer binding. A later request verifies the signature and customer state, then the live database session, membership, and existing staff/facility permissions. |
| Routing | Every pilot database lease checks the connected database name, session and effective login, expected protected customer UUID, ready flag and non-superuser status before any patient, staff, settings or audit query. A changed marker or valid connection for another hospital fails closed. A supplied HTTP header, URL field or body key cannot choose a pool. The familiar tab context header includes the customer too, so a stale A tab with a B login is rejected. |
| SQL roles | Each customer database is created with connections disabled. The disposable bootstrap process revokes `PUBLIC` database permissions before permitting connections. The database/schema owner is a separate NOLOGIN role. Runtime is a dedicated login inheriting application grants through `his_runtime`, with `CONNECT` only to its own customer database among tested databases. Runtime gets read-only access to its local `public.lifehis_customer_identity` marker. The marker is technical routing metadata outside the business schema. No bootstrap credentials are supplied to Fastify. |
| Shared business code | Existing Fastify routes, repos, password and session logic, Department Master, Service Center, hospital/facility permissions, audit feed and the original v16 rendering are reused. Migrations 001–009 and the existing audit scanner/installer are unchanged. |
| Reports | The pilot-only authenticated report-input route reads both the patient and current hospital display name under verified context. It uses the same permission as patient reads. Chrome generated and checked a small PDF from that route for each hospital. Real token-slip previews use the verified facility name in pilot mode. There is no shared branding cache, PDF storage service or job queue in this pilot. The browser registration retry key includes the customer. |

Source: [App wiring](../../../server/app.ts) · [Tenant directory and signed sessions](../../../server/tenancy/access.ts) · [Pool and verification](../../../server/tenancy/pools.ts) · [Database wrapper and audit context](../../../server/db.ts) · [Internal provisioning](../../../scripts/saas-pilot/provision.mjs) · [Integration tests](../../../tests/saas-pilot.test.mjs)

## Provisioning workflow

1. Start a scratch cluster with `scripts/saas-pilot/lab.mjs`. It allocates a new temporary directory and a loopback port, verifies the actual data directory, uses SCRAM, and generates separate secrets in memory. It never reads the LAN preview connection.
2. Call the provisioner with the synthetic customer specification. It serializes local administrative calls and takes a cluster-bootstrap advisory lock. Create the customer database and restricted roles, lock down access, install the protected routing marker, and apply the standard migrations as the tenant's migration owner.
3. Load the existing synthetic fixtures and customer-specific labels. Check the checksummed migration ledger and all supported audit tables. Give the restricted role access, verify it can connect and cannot alter protected data or create business objects, then return the routing entry. No route is added by the provisioning tool itself.
4. Call it again with unchanged credentials and a ready identity to verify the existing database without reseeding. Checksum, audit or privilege problems fail the call. A colliding role or missing or non-ready identity stops it and reports a partial state. Recover through a reviewed administrative action. The provisioner never deletes records, roles or databases as a recovery measure.

The test provisions Hospital A and Hospital B, re-verifies A, and demonstrates a partial-role collision. Each database received nine migrations and passed audit compliance for 24 tables. The standard fixture includes a secondary facility to verify that customer isolation does not replace facility authorization.

## Test and recovery routine

From the pilot worktree, with Node dependencies, Chrome, and `pdftotext` available:

```bash
npm run build
node --test tests/saas-pilot.test.mjs
```

To include the logical restore rehearsal, set `HIS_PG_BIN` to the directory containing PostgreSQL 18 `pg_dump` and `pg_restore`. On this workstation the extracted tools also need the companion libpq directory. To run all regressions and the existing opt-in source comparison:

```bash
pg_tools="$(realpath ../work/ceo-db-query/client/usr/lib)"
comparison_dir="$(mktemp -d /tmp/lifehis-pilot-admin-comparison.XXXXXX)"
HIS_BATCH1_EVIDENCE_DIR="$comparison_dir" \
HIS_PG_BIN="$pg_tools/postgresql/18/bin" \
LD_LIBRARY_PATH="$pg_tools/x86_64-linux-gnu" \
npm test
```

The tested environment used Node 24.22.1, PostgreSQL 18.6, Chrome 156.0.8078.47, one Fastify process for the interleaved traffic, `max_connections=40`, and `shared_buffers=128MB`. The run made 40 interleaved synthetic patient reads through the genuine HTTP route while two hospital pools used up to two connections each. PostgreSQL reported four runtime backends. The negative and restart tests also start separate Fastify instances in sequence. The interleaving measured correctness and backend count. It was not a latency, capacity or production load test.

**Verified regression result:** `npm test` exited 0 with 39 passed, 0 failed, and 0 skipped, including the 31 existing results and eight pilot results counted by Node. The optional v16 comparison and logical restore were enabled. [Test transcript](test-run.txt)

### Verified negative and recovery cases

- Both runtime logins were denied foreign database connections and role switching. Raw cross-database SQL failed with `0A000`; foreign connection, raw audit mutation, and attempts to write the customer marker or assume ownership failed with `42501`.
- Missing, disabled or forged customer context was denied. A stale tab with the other hospital’s cookie and otherwise-identical staff/facility identifiers was rejected. Hospital B’s valid database and login deliberately supplied for Hospital A and a deliberately altered local marker both returned `503 TENANT_DATABASE_MISMATCH` before returning patient or report data. An unreachable endpoint returned a generic 503. A removed staff routing membership no longer authorized an existing session in a fresh app instance.
- Both hospitals had the same patient UUID and number. Each returned its own name, and customer-specific patient IDs returned 404 in the other hospital. A controlled Department create in each database and an A update survived a fresh app instance. Chrome loaded the existing Department Master for both customers and after reload. The test confirmed the correct authors and restricted login principals from `his.z_departments`, and the other hospital’s records were absent from the list and audit feed. An ordinary receptionist could not create a department, and the `BRANCH` admin could not read `MAIN` records.
- The directory held 50 registrations, including 48 placeholder entries with no database provisioned. Before verified sign-in there were zero tenant connections. A separate capacity test verified same-PID reuse, saturation rejection, idle eviction, and shutdown drain.
- Both PDFs had the intended patient, customer UUID and configured hospital heading despite identical facility code and patient ID. The underlying report endpoint refused the swapped pool. The experiment generates temporary PDFs named by customer and patient and removes them with the disposable cluster.
- `pg_dump` exported A to a custom-format archive. `pg_restore --single-transaction --exit-on-error` restored it to a fresh database in the disposable cluster. All 24 per-history counts and digests, department digest, sample patient, tenant marker, and nine ledger entries matched A. B’s checked counts and digests stayed equal. The synthetic archive was 301,452 bytes in the full run. Both original runtime logins were denied access to the restored destination until a deliberate cutover. This is a logical per-database restore to a separate destination. PostgreSQL point-in-time recovery restores a cluster; per-hospital recovery from such a backup would need an isolated restore followed by extraction. [PostgreSQL logical restore](https://www.postgresql.org/docs/18/app-pgrestore.html) · [Point-in-time recovery](https://www.postgresql.org/docs/18/continuous-archiving.html)

## Connection budget for 50+ registered customers

Default pilot limits are **8 open customer pools × 2 connections = up to 16 runtime connections per Fastify process**. Pools open only on demand. Idle pools close after 30 seconds by default; when at the cap, one idle pool can retire before another opens. If all pools have active or pending leases, new hospitals get a retryable 503. Acquisition waits up to three seconds for a per-hospital connection. Closing waits for borrowed connections and stops new acquisitions. The identity check adds one SQL round trip on each pilot checkout.

Plan using **replicas × max open customer pools × per-pool cap**, plus workers, monitoring, migrations, backups and administrative headroom. Two processes with the defaults can reach 32 application connections. This pilot has no global cross-process quota. Fifty registered hospitals alone do not determine the active connection count. If many hospitals are active together, measure pool contention and idle churn with a representative workload before setting caps and planning future instance placement. [Node-postgres pool behavior](https://node-postgres.com/apis/pool)

## Pending before Company Super Admin integration

- Obtain tester sign-off for Administration and engineering approval for production routing, operational ownership and recovery objectives. A small separate test is not a production rollout.
- Replace the startup fixture maps with a managed, authoritative customer directory and secret references. Define staff membership for people who work at multiple customers, revocation propagation, signature rotation across replicas and secure production ingress. The pilot supports one customer per login ID.
- Run provisioning from a private, separately authorized worker with durable requested/provisioning/validated/active status, least-privilege migration access, rollback or recovery guidance and a verified route activation step. Verify connection grants before publishing routing. Give future Company Super Admin its own company-level authorization boundary.
- Require a verified customer ID for each background job and check it again on checkout. Brand cache and output ownership must carry the customer ID, facility and revision where appropriate. Check ownership again on download. Job execution, production report storage and report delivery were outside this pilot.
- Rehearse cross-instance restore and controlled failover before production. The lab used one shared instance; a superuser, shared resource problem or instance outage still has a broad impact. Runtime credentials are trusted by the existing audit attribution mechanism and must remain server-side.
