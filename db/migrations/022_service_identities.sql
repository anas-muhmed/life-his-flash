CREATE TABLE his.service_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120 AND name !~ '[[:cntrl:]]'),
  classification text NOT NULL CHECK (classification IN ('consultation','lab','surgery','radiology','general','package')),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  UNIQUE (id,name,classification)
);

ALTER TABLE his.services
  ADD COLUMN logical_service_id uuid,
  ADD CONSTRAINT services_logical_classification CHECK (logical_service_id IS NULL OR classification IS NOT NULL),
  ADD CONSTRAINT services_logical_facility_unique UNIQUE (logical_service_id,facility_id),
  ADD CONSTRAINT services_logical_fields FOREIGN KEY (logical_service_id,name,classification)
    REFERENCES his.service_identities(id,name,classification) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE his.service_facility_grants (
  identity_id uuid NOT NULL REFERENCES his.staff_identities(id),
  facility_id text NOT NULL REFERENCES his.facilities(id),
  can_edit boolean NOT NULL DEFAULT false,
  PRIMARY KEY (identity_id,facility_id)
);

GRANT SELECT ON his.service_identities,his.service_facility_grants TO his_runtime;
GRANT INSERT (name,classification),UPDATE (name,classification,revision) ON his.service_identities TO his_runtime;
GRANT UPDATE (logical_service_id) ON his.services TO his_runtime;
