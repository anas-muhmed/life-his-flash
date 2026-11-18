# ADR · hospital and platform ownership

**Status:** facility isolation remains the implementation boundary. Tenant ownership and production storage are pending owner approval.

A tenant would represent the contracting hospital organization. A facility represents an operating branch. Today, verified staff sessions resolve one facility via the existing employee and identity relationship. Routes derive scope from that session, and site-bound IDs and foreign keys use the facility. Tenant identity does not exist in the active authorization model. Keep existing site filters and composite keys. Prototype wording about enterprise masters provides neither tenant identity nor authority.

For shared hosting, introduce tenant and tenant-to-facility membership additively. Inventory duplicates by existing facility before any uniqueness or master-sharing change. Add candidate tenant keys and backfill from approved ownership. Dual-check tenant and facility on new requests, test isolation and review role delegation before widening any read. App scoping is the existing implementation. PostgreSQL row policies could provide a second layer after evaluating connection-pool context, privileged support paths, background work and fail-closed behavior. A database per customer is another option when isolation or operating requirements justify separate provisioning, migrations, reporting and backup.

Use a distinct company principal and session audience if Batch 2 is approved. Company entitlements and licensing are separate from hospital permission grants. Access to patient data requires a scoped hospital authorization. Platform support access, if approved, needs a separately audited and time-limited workflow. Batch 1 has no such operator grant.

Rohan's `his` schema contains the business data, approved projections and infrastructure. Preserve history with the underlying data when migrating ownership. New network or regulatory retention decisions remain pending.

## Database relationships

```mermaid
erDiagram
 FACILITIES ||--o{ DEPARTMENTS : scopes
 FACILITIES ||--o{ SERVICE_CENTERS : scopes
 SERVICE_CENTERS ||--o{ DEPARTMENTS : same_site_parent
 FACILITIES ||--o{ EMPLOYEES : scopes
 DEPARTMENTS ||--o{ EMPLOYEES : member
 EMPLOYEES ||--o| STAFF_IDENTITIES : staff_login
 EMPLOYEES ||--o{ EMPLOYEE_ROLES : assigned
 ROLES ||--o{ EMPLOYEE_ROLES : grants
 ROLES ||--o{ ROLE_PERMISSIONS : permits
 FACILITIES ||--o{ ROLES : owns_local_roles
 FACILITIES ||--o| HOSPITAL_SETTINGS : configures
 FACILITIES ||--o{ HOSPITAL_VISIT_TYPES : configures
 VISIT_TYPES |o--o{ HOSPITAL_VISIT_TYPES : built_in_overrides
 DEPARTMENTS ||--o{ SOAP_TEMPLATES : scope
 EMPLOYEES |o--o{ SOAP_TEMPLATES : consultant_scope
 EMPLOYEES ||--o| OPD_SCHEDULE_TEMPLATES : configures
 EMPLOYEES ||--o{ CONSULTANT_DAYS : roster
 CONSULTANT_DAYS ||--o{ SCHEDULE_SLOTS : contains
 SCHEDULE_SLOTS ||--o{ APPOINTMENTS : booked
 DEPARTMENTS ||--o{ Z_DEPARTMENTS : history
```

The final association represents trigger capture; it intentionally has no FK into the mutable business row. That lets DELETE retain its previous snapshot. Every supported business table has its own protected history. Native operational event ledgers are append-only and excluded from recursive provisioning.
