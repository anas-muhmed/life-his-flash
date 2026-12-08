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
