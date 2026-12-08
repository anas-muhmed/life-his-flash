-- Amounts use integer minor units, matching existing service tariffs.
-- An inactive revision is an explicit stop from its effective date.
CREATE TABLE his.service_tariff_revisions (
  facility_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  service_id text NOT NULL,
  tariff_group_id uuid NOT NULL,
  effective_from date NOT NULL,
  amount_minor integer CHECK (amount_minor >= 0),
  active boolean NOT NULL,
  PRIMARY KEY (facility_id,id),
  FOREIGN KEY (facility_id,service_id) REFERENCES his.services(facility_id,id),
  FOREIGN KEY (facility_id,tariff_group_id) REFERENCES his.facility_tariff_groups(facility_id,tariff_group_id),
  UNIQUE (facility_id,service_id,tariff_group_id,effective_from),
  CHECK ((active AND amount_minor IS NOT NULL) OR (NOT active AND amount_minor IS NULL))
);
GRANT SELECT ON his.service_tariff_revisions TO his_runtime;
GRANT INSERT (facility_id,service_id,tariff_group_id,effective_from,amount_minor,active)
  ON his.service_tariff_revisions TO his_runtime;
