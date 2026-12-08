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
