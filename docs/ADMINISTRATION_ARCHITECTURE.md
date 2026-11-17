# Administration foundation decisions

## Database and permissions

Migration 004 preserves existing tables, IDs, three migration files, and the compact mobile index. Department and Service each receive a nullable, facility-composite FK to Service Center. Existing relationships remain unassigned pending a confirmed mapping. Department Master itself is deferred. Active children require an active center. Center deactivation is rejected while either kind has an active reference. Inactive references remain valid. The child obtains a shared lock on its target center and the parent update locks the same row. The dependency gate operates at PostgreSQL READ COMMITTED, the supported default. Status changes are preferable to deleting records. The UI and API expose deactivation, while a separately authorized SQL DELETE is subject to the FK and history trigger.

The existing verified staff session supplies the facility and the authorization decision. The IT Admin fixture role has explicit read and write permissions for Service Center. The pre-existing read-only master overview remains available to its authorized reviewer. Physical names live in repositories and migrations. A future legacy adapter or compatibility view must preserve the scoped IDs, dependencies, and revision semantics.

## Metadata, policy and trust

Every ordinary application table in `his` and `audit`, plus the migration ledger, receives twelve typed columns. Existing canonical creation timestamps supply UTC date/time where available. Historical actor, IP, and unavailable times remain null. Before-row triggers set insert metadata from context and preserve it on updates. Update metadata remains null until the first actual UPDATE. Timestamps use PostgreSQL statement time in `timestamptz`. The split fields are UTC. A statement affecting multiple rows shares a timestamp.

An opaque cookie is validated against the staff session and permission mapping. The API sets verified staff ID, facility, display name, network peer and request UUID once per write transaction using a transaction-local setting on the same pooled connection. Commit or rollback clears the setting. Only the trusted runtime database principal can contribute HTTP identity. Support engineers use separate named, non-owner database principals and least-privilege DML grants. Their updates fall back to actual login, PostgreSQL's client address, and database-peer or database-local provenance even if they set the same custom variable. The technical boundary includes protection of the runtime credentials. Table owners/superusers can change database enforcement and require separate operational controls. Normal staff have neither direct credentials nor audit write privileges.

Proxy trust is disabled. Fastify uses the actual socket peer and ignores client-supplied forwarded IP headers. Behind a reverse proxy this records the proxy peer. Before enabling original-client attribution, configure explicit trusted proxy addresses and header sanitization at that boundary. Direct local socket connections can lack a network IP. Global master and support rows without a known facility leave it null.

After-row triggers write `audit.z_<table>` with source identity, operation, before/after values, actor/facility, database login/IP provenance, request UUID where present, transaction ID and timestamp. History rows carry creation metadata too. Native audit/event tables and generated histories are append-only with no recursive history capture. Truncate is blocked. Secrets and retry material are removed, session and registration command history use separate non-secret IDs. Patient snapshots keep only ID/facility/UHID. Metadata and history commit atomically. Both normal edits and approved status changes appear as UPDATE with old/new values.

The owner-review horizon defaults to 365 days. A cluster operator can set `his.audit_retention_days` using database configuration during deployment and inspect it with `SELECT audit.retention_days()`. This configuration expresses a policy preference. History is kept until formal retention and deletion authority is approved.

## Extension levels

| Change | Where it belongs |
|---|---|
| Add another center | IT Admin creates a row using the existing form and API. |
| Add a configurable field | Define its type, allowed values, audience and behavior, then extend reviewed field configuration, validation, and persistence contract as appropriate. |
| Add a master type | Register the new form/list configuration, permission and service/repository mapping. Install the metadata and history hooks with reviewed keys and snapshot policy. |
| Change physical schema | Use a versioned migration, with explicit mappings and upgrade tests. Treat existing IDs and historical rows as durable data. |
| Change business rules | Decide the rule with its owner and encode validation, authorization, transactional safeguards and tests. |

The UI shares field rendering, paging and mutations for this shape. The service separates normalization, transactional change rules and conflict translation from SQL. The first adapter is typed to Service Center, so new master types can reuse these patterns with explicit relational semantics.
