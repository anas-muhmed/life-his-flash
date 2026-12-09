-- Comparison identities are assigned explicitly by the tenant database owner.
-- Local groups remain authoritative for availability and price revisions.
CREATE TABLE his.tariff_group_comparisons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100)
);

ALTER TABLE his.tariff_groups
  ADD COLUMN comparison_id uuid REFERENCES his.tariff_group_comparisons (id),
  ADD CONSTRAINT tariff_group_comparison_per_facility UNIQUE (facility_id,comparison_id);

GRANT SELECT ON his.tariff_group_comparisons TO his_runtime;
