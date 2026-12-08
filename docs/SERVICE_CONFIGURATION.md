# Service configuration foundation

The existing `his.services` record remains the source of service identity, classification, assignment and tariffs. Migration 019 adds nullable service category, gender, CPT identifier, sort order and three behavior flags. Existing values remain unspecified. The existing transactional service audit captures these fields in `his.z_services`; older clients can omit the new fields when editing without replacing them. The catalogue continues to sort by code. No downstream order eligibility or messaging behavior is implied by the configuration.

Service Details, Applicability & Processing, Location & Accounting, and Tariff Configuration share one form and one transactional service save. Existing department, service center and optional accounting Service Group links remain in use.

Future work requires explicit business decisions:

- Applicable visit types: the Visit Type Master has built-in and hospital-specific records. Confirm one versus multiple types, the meaning of all/both, and behavior for inactive types before designing the relationship.
- Location mappings: preserve existing department and service center references until cardinality, primary location and dependency rules are approved. A service-to-location relation is the proposed extension point.
- External labs: the external flag records configuration only. Define External Lab Master and a service-to-lab relationship after its fields and cardinality are approved.
- “Power-wise service name”: clarify terminology before adding alternate naming or payer relationships.
- Tariffs: the existing standard and insurance/corporate amounts and GST remain authoritative. Future tariff plans, effective dates and location-specific pricing need separate requirements.
