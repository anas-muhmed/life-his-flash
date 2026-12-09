# Service configuration foundation

The existing `his.services` record remains the source of service identity, classification, assignment and tariffs. Migration 019 adds nullable service category, gender, CPT identifier, sort order and three behavior flags. Existing values remain unspecified. The existing transactional service audit captures these fields in `his.z_services`; older clients can omit the new fields when editing without replacing them. The catalogue continues to sort by code. No downstream order eligibility or messaging behavior is implied by the configuration.

Service Details, Applicability & Processing, Location & Accounting, and Tariff Configuration share one form and one transactional service save. Applicable visit types use a many-to-many relationship to built-in and facility-specific Visit Type Master records. An empty selection means unspecified and does not impose ordering restrictions. Existing department, service center and optional accounting Service Group links remain in use.

Future work requires explicit business decisions:

- Applicable visit types: selections may include multiple built-in or facility-specific visit types. Existing inactive selections can be retained, while newly selected types must be active. The business meaning of an empty selection and any downstream enforcement remain to be confirmed.
- Location mappings: preserve existing department and service center references until cardinality, primary location and dependency rules are approved. A service-to-location relation is the proposed extension point.
- External labs: the external flag records configuration only. Define External Lab Master and a service-to-lab relationship after its fields and cardinality are approved.
- “Power-wise service name”: clarify terminology before adding alternate naming or payer relationships.
- Tariffs: the existing standard and insurance/corporate amounts and GST remain authoritative. Future tariff plans, effective dates and location-specific pricing need separate requirements.

## Tariff group foundation

Migration 020 creates facility-scoped `his.tariff_groups` and `his.facility_tariff_groups`, with transactional audit history. General, Deluxe and AC are initial group records. Availability is configured explicitly for the signed-in user's facility and remains separate from group status. The facility is an existing authorization and operational scope, not an established organization-wide branch hierarchy. No cross-facility or cross-tenant editing is exposed. Group deactivation retains mapping records. The pricing implementation must check both group and mapping status and preserve historical references.

No price revisions, tariff resolver, billing changes, or historical tariff calculations are implemented in this phase. The meaning of an organization spanning multiple hospital tenants and authorized branch administration remains a business decision.

## Effective-dated tariff API

Migration 021 adds `his.service_tariff_revisions`, scoped by `(facility_id, service_id, tariff_group_id)`. Its composite foreign keys require a service and an existing facility/group mapping in the same facility. The unique effective date per context prevents conflicting concurrent revisions. Amounts are integer paise, consistent with the existing service master; zero is a valid amount. An active revision requires an amount and an inactive revision requires a null amount. Runtime access is insert-only for revisions, while `his.z_service_tariff_revisions` captures transactional audit events.

An authorized service administrator creates a revision through `POST /api/v1/admin/services/:id/tariffs` with `{groupId,effectiveFrom,amountMinor,active}`. The server checks the active service, tariff group and mapping under transaction locks. Newly entered effective dates before the current date in the facility time zone are rejected as a temporary safeguard pending business policy. Existing historical data is not migrated or modified. `effectiveFrom` is inclusive.

`GET /api/v1/admin/services/:id/tariffs/resolve?groupId=...&businessDate=YYYY-MM-DD` selects the latest effective date on or before the supplied business date, including inactive revisions. Active returns `status: available` and the revision; inactive returns `status: unavailable`, `reason: inactive`; no row returns `reason: unconfigured`. An inactive revision stops the rate at its effective date, rather than reactivating an older revision. A later active revision starts a new rate. Historical lookup uses the revision timeline even if a group or mapping is currently inactive. There is no other-facility or other-group fallback. This resolver is not connected to billing.

`GET /api/v1/admin/services/:id/tariffs/history?groupId=...&businessDate=YYYY-MM-DD` returns `current`, up to 50 `scheduled`, and five `previous` revisions by default. `limit` controls previous results from 1 to 50. Pass `before` as the last displayed previous `effectiveFrom` to retrieve older entries, and `scheduledAfter` as the last displayed scheduled date to page future entries. `hasMorePrevious` and `hasMoreScheduled` signal additional rows. Business revisions are retained separately from technical audit history.

Legacy standard, insurance/corporate and GST fields remain unchanged on `his.services`. They are not automatically assigned to a group or facility pricing context. Questions still requiring a business decision include retroactive corrections, how invoices choose a business date, pricing activation policy, organization-wide branches, and the integration of payer-specific pricing.

## Integrated workspace save

The service create and edit requests accept an optional `tariffs` array of `{groupId,effectiveFrom,amountMinor,active}`. Service fields, visit-type selections and every proposed tariff revision are written within the same tenant-local transaction. A duplicate date, unavailable group, invalid date or failed audit aborts the entire save. Existing clients may omit the array. The legacy tariff fields and billing lookup retain their established behavior.

The facility matrix uses `GET /api/v1/admin/services/:id/tariffs/matrix`, which returns the authenticated facility's name, current facility date and enabled groups with their current revision and scheduled count. For a new service the client uses the reserved `new` identifier to load enabled groups without creating a service. Tariff history continues to use the revision history endpoint. Missing prices remain unconfigured; no legacy values are copied into the new pricing contexts.

## ZOE-SVC-003 Phase 1

Migration 022 adds two audited tables. `his.service_identities` holds a stable tenant-local UUID, shared name, classification and revision. A nullable `his.services.logical_service_id` links an existing facility record. The unique constraint covers logical ID and facility, and a deferred foreign key covers logical ID, name and classification. The database checks shared field consistency at commit. Each linked facility keeps its local code, price, location, accounting and applicability. Existing services start unlinked.

`his.service_facility_grants` relates a tenant-local staff identity to an existing facility. A row permits service reads and `can_edit` permits service writes when the staff role also has the corresponding feature permission. Existing requests without an explicit facility use the signed-in staff member’s facility and existing role permissions. Explicit facility requests require a grant. Grant provisioning uses the database owner pathway. Migration 022 provisions zero grants and assigns the shared edit permission to zero roles.

- `GET /api/v1/admin/services/facilities` lists explicit grants and indicates whether the actor has both service and shared edit permissions.
- Catalogue, options, create, edit, status and tariff revision endpoints accept an optional `facilityId` query parameter. Catalogue rows include the nullable `logicalServiceId`. Tariff Group Manager continues to operate in the session facility.
- `POST /api/v1/admin/services/identities` accepts `name`, `classification` and one or more `links` containing `facilityId`, `serviceId` and the local `revision`. The selected services must match the supplied shared fields. Each link is an explicit decision.
- `GET /api/v1/admin/services/identities/:logicalId` returns the identity and links visible under the actor’s facility grants. `POST .../identities/:logicalId/edit` takes the shared `revision`, new name and classification, and optional new links. Mutations require `admin.services.shared-write`, `admin.services.write`, and edit grants covering every existing or proposed facility. Shared edits update local projections and bump their revisions in the same transaction. Explicitly scoped writes use the tenant-unique staff identity UUID for audit attribution and record the affected facility on each local service event. Existing local edits still save local fields and receive a conflict if they try to change a linked name or classification.

```mermaid
flowchart LR
  I["Logical service · name and classification"] --> A["Main service · local ID, code and configuration"]
  I --> B["Branch service · local ID, code and configuration"]
  A --> T1["Main tariff revisions"]
  B --> T2["Branch tariff revisions"]
```

Common failures include missing facility grants, stale revisions, mismatched shared fields at linking, and a second mapping for the same facility. The operation rolls back if a proposed link fails. Resolve field conflicts on the relevant local records before explicitly linking them. Existing IDs remain valid for OP references.

Run the build and regression suite from this checkout. Set `HIS_PG_BIN` to the directory containing PostgreSQL 18 `pg_dump` and `pg_restore` to include the logical restore test.

```sh
npm run build
node --test --test-concurrency=1 tests/browser.test.mjs tests/integration.test.mjs tests/saas-pilot.test.mjs tests/services-tariff-browser.test.mjs tests/services-tariff.test.mjs tests/tariff-engine.test.mjs
```

Owner check

1. Which ID should an existing tariff revision continue to reference?
2. Which grants does an administrator need to rename a service linked to two facilities?
3. If the second proposed link fails, what happens to the identity and first link?

## Branch workspace

Use **Administration → Services & Tariff Master** to create or edit a service. The catalogue can switch among authorized facilities. The workspace keeps a draft per facility and submits the pending branches through `POST /api/v1/admin/services/workspace`. This endpoint combines the existing service, visit-type and tariff save with the shared identity in one transaction. Existing single-facility callers can continue to use their original contract.

A new logical service creates local records only for the submitted branches. Extending an unlinked service keeps that original branch record and explicitly creates the selected additional branch records. An existing service in another facility can be linked using the explicit Phase 1 identity API after comparing the fields. The workspace never infers a link from a matching code or name. A duplicate local code must be corrected before extending the service. Linked records share name and classification. Local codes, pricing, locations, and processing fields remain facility-owned.

Manage tariff group definitions and availability through **Administration → Tariff Group Master** for the signed-in facility. The service workspace shows the selected facility’s available groups, with older history for unavailable groups accessible below the rate table. The existing Bulk tariff revision control opens a demonstration with a disabled Apply action.

On port 4183, the synthetic Hospital A `it-admin` can review **Review fixture · Ultrasound** across MAIN and BRANCH. Its MAIN General price is ₹0 and the BRANCH General price is ₹475. MAIN also has scheduled and superseded rates. Hospital B’s `it-admin-b` uses a single-facility catalogue and offers the empty group state. The finance preview provisions these fixtures explicitly, outside the migrations.

```sh
npm run build
node scripts/verify-service-workspace.mjs
node --test --test-concurrency=1 tests/browser.test.mjs tests/integration.test.mjs tests/saas-pilot.test.mjs tests/services-tariff-browser.test.mjs tests/services-tariff.test.mjs tests/tariff-engine.test.mjs
```

```mermaid
sequenceDiagram
  participant Staff
  participant Workspace
  participant API
  participant PostgreSQL
  Staff->>Workspace: Edit MAIN and BRANCH drafts
  Workspace->>API: Submit both configurations
  API->>PostgreSQL: Validate grants, lock identity and save branches
  alt All entries valid
    PostgreSQL-->>API: Commit service, tariffs and audit records
    API-->>Workspace: Reload persisted catalogue
  else Invalid field, relationship or tariff date
    PostgreSQL-->>API: Roll back transaction
    API-->>Workspace: Show error and retain both drafts
  end
```

Owner check

1. Which permission is required to rename a service across branches?
2. What happens to a BRANCH change when a duplicate date prevents saving MAIN?
3. Which fields does the current billing flow use for prices?

## Branch tariff comparison

The service workspace places branch operations alongside pricing, with one facility selector in the financial header. **Configure prices** is the editable view. **Compare branches** shows the current, next scheduled and proposed rates across authorized facilities. Select a branch name in the table to return to that branch’s editor. The branch filter appears when more than four facilities are available. The table keeps its tariff group column visible during horizontal scrolling. Saving still submits one transaction for the selected drafts. The footer counts changed branches and tariff proposals.

Migration 023 gives a local tariff group an optional link to an audited `his.tariff_group_comparisons` identity. A facility can have at most one group in each comparison identity. The tenant database owner assigns those links after finance confirms the correspondence. The application role can read them. Unlinked groups appear on their own rows, with the facility name. The migration creates zero links, availability mappings or prices. Tariff Group Master in Administration uses the existing service view and edit permissions with facility grants for cross-branch changes. Group definitions, availability and pricing history retain their local keys.

`GET /api/v1/admin/services/tariff-comparison` takes a logical service ID or a facility-local service reference. It returns only session-facility and explicitly granted facilities. Optional facility filters are validated against the same grants. The on-demand snapshot batches the branches in one PostgreSQL query, using existing revision indexes for the current and next rates. Detailed history is loaded only when requested, starts with five superseded revisions, and can page older entries. No separate pricing engine is involved.

**Accommodation dependency.** The bed board and accommodation flows exist in the prototype. The app-owned PostgreSQL schema has no persisted facility-scoped room category or accommodation master. When a persisted room category has a stable facility-local key and an authorized maintenance route, a future mapping can link that key to `(facility_id, tariff_group_id)` in the existing group availability table. Several room categories may use the same group. Posted financial records should carry the charge amount and its selected pricing context so later tariff changes cannot alter those records.

**Review data.** On port 4183, sign in as synthetic `it-admin` and open **Review fixture · Ultrasound**. Compare MAIN and BRANCH for General, Deluxe and AC. **Review fixture · Main-only service** demonstrates a saved inactive price and an unconfigured branch. The other synthetic tenant demonstrates a single-authorized-facility and no-group experience. All links and prices for these review cases are set up by the finance preview fixture script.

```mermaid
flowchart LR
  F["Authorized facility"] --> S["Facility service"]
  F --> G["Local tariff group and availability"]
  S --> R["Effective-dated revision"]
  G --> R
  G -. explicit correspondence .-> C["Shared comparison identity"]
  C --> V["Compare branches"]
  R --> V
```

Owner check

1. What determines whether two General groups share a comparison row?
2. How do you tell a proposed price from the rate already in force?
3. What happens to the other branch’s changes when one effective date conflicts?
