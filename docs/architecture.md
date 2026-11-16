# Proposed architecture

[OBSERVED] The v14 HTML is vanilla JavaScript with template replacement, hash routes and full localStorage snapshots. Styling/icons presently load by CDN. [System blueprint](HIS_SYSTEM_BLUEPRINT.md)

[PROPOSED] Follow v2. Keep vanilla JS/HTML and incrementally split via Vite with precompiled Tailwind and pinned dependencies. Use Node LTS, TypeScript, Fastify, typed contracts/OpenAPI, Kysely/pg, versioned PostgreSQL migrations via local Docker Compose and authorized Supabase PostgreSQL for the target. Group code by identity/catalog, OP, IP, clinical/nursing, finance, LIS, pharmacy, purchasing/inventory, and projections in one API service. Module commands share a transaction where obligations are coupled. Repositories/query and migration code own physical names. Stable API and domain IDs survive naming changes.

~~~mermaid
flowchart LR
    Browser["v14-compatible browser"] <-->|"Staff session"| Auth["Approved staff identity / Supabase Auth"]
    Browser -->|"HTTPS, session, command ID and version"| API["Typed Fastify API at /api/v1"]
    API --> Command["Scoped domain command and transaction"]
    API --> Query["Scoped projections and repositories"]
    Command --> Query --> PG[("PostgreSQL")]
    Command --> Audit[("Append-only material audit")]
    API --> Ops["Health, structured logs and safe metrics"]
~~~

1. Verify staff tokens at the boundary and map active employee with scoped feature approval, location/ward/store and care access. Deny absent entitlements. Verify per record and sensitive field. Keep true actor distinct from ordering provider and approver. Clinical data schema stays private or explicitly restricted. No secrets or privileged direct database access in the browser.
2. Cross-domain changes verify version/state under one transaction with narrow locks, PK/FKs, checks, idempotency and unique source constraints. Bind idempotency to actor/scope/operation and payload fingerprint. Report typed permission, validation, stale version and conflict errors without exposing data.
3. Server issues business numbers, derives timestamps and facility service date, calculates amounts with decimal/integer precision and freezes tariff/line/tender snapshots. Authoritative status survives refresh and independent sessions. [Workflow invariants](workflow-invariants.md)
4. Keep filters, modals and input buffers in the browser. Use bounded DTOs, paginated detail, server aggregates, debounced scoped search, and cancellation/sequencing for stale queries. Preserve focus/scroll and layout. Validate rendering, uploads and rate-limited sensitive paths. Patient data never uses a public shared cache.
5. Establish safe request IDs, timing, query/payload/pool metrics and health/ready probes in the first executable slice. Bound pools based on aggregate connection budget. Check direct IPv6 vs session pooler in the approved target using actual Dashboard settings. Use a single HTTPS backend and static frontend. Deployment, credentials and PHI need approval. [Measurement plan](metrics/README.md)

[UNVERIFIED] Runtime/framework versions, Supabase network/auth compatibility, provisioned staging and external integrations. Verify at the applicable slice. No application code or schema has been built in Mode 1.

## Slice 1 implementation

[OBSERVED] The v14-compatible vanilla UI under web/ calls Fastify /api/v1 over loopback. Separate session, catalog read and registration repositories use parameterized pg queries with typed result projections. The database port is local and the compiled static build is served from the same origin. OpenAPI at /api/v1/openapi.json derives from route contracts. Physical identifiers live in repositories, migrations and database tooling. PostgreSQL supplied the authoritative data shown by two separate staff contexts.

| Boundary | Verified behavior |
|---|---|
| Session | Server verifies the opaque cookie's stored hash, expiry/revocation, active employee and grants. Synthetic sign-in uses generated credentials and scrypt. Browser SameSite/HttpOnly and origin check protect the local command path. |
| Registration | Fastify validates body and idempotency key, then applies Create. The transaction claims the key, locks roster, inserts subject/encounter/visit/token/audit and records the token outcome. Failed audit rolls back all effects. |
| Reads | Query scopes derive from the session. Search takes a body so clinical identifiers stay out of URLs. Queue projections max 50 rows and search max 8. Master views are read-only and independently authorized. |
| Health and diagnostics | Health and DB readiness endpoints, request IDs, safe structured status/bytes/timings, and opt-in DB-call telemetry. Append-only audit via database grants. |
| Limits | Database FKs guard facility relationships while the service enforces read scope. The local runtime DB role can read the private schema for authorized API operations. A later hosted configuration needs specific tenancy, retention, secret rotation and Supabase verification. |

[Evidence and reproduction](evidence/slice-1/README.md)
