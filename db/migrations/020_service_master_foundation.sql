CREATE TABLE his.service_visit_types (
  facility_id text NOT NULL,
  service_id text NOT NULL,
  visit_id text NOT NULL,
  builtin_id text REFERENCES his.visit_types(id),
  custom_id text,
  PRIMARY KEY (facility_id,service_id,visit_id),
  FOREIGN KEY (facility_id,service_id) REFERENCES his.services(facility_id,id),
  FOREIGN KEY (facility_id,custom_id) REFERENCES his.hospital_visit_types(facility_id,id),
  CHECK (((builtin_id=visit_id AND custom_id IS NULL) OR (custom_id=visit_id AND builtin_id IS NULL)) IS TRUE)
);
CREATE TABLE his.tariff_groups (
  facility_id text NOT NULL REFERENCES his.facilities(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (code ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' AND length(code)<=32),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order>=0),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 0 CHECK (revision>=0),
  PRIMARY KEY (facility_id,id),
  UNIQUE (facility_id,code)
);
CREATE TABLE his.facility_tariff_groups (
  facility_id text NOT NULL,
  tariff_group_id uuid NOT NULL,
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (facility_id,tariff_group_id),
  FOREIGN KEY (facility_id,tariff_group_id) REFERENCES his.tariff_groups(facility_id,id)
);
GRANT SELECT ON his.service_visit_types,his.tariff_groups,his.facility_tariff_groups TO his_runtime;
GRANT INSERT,DELETE ON his.service_visit_types TO his_runtime;
GRANT INSERT (facility_id,id,code,name,sort_order,active), UPDATE (code,name,sort_order,active,revision) ON his.tariff_groups TO his_runtime;
GRANT INSERT (facility_id,tariff_group_id,active), UPDATE (active) ON his.facility_tariff_groups TO his_runtime;
INSERT INTO his.tariff_groups(facility_id,code,name,sort_order)
SELECT f.id,g.code,g.name,g.position FROM his.facilities f
CROSS JOIN (VALUES ('GENERAL','General',1),('DELUXE','Deluxe',2),('AC','AC',3)) g(code,name,position)
ON CONFLICT(facility_id,code) DO NOTHING;
