ALTER TABLE his.services
  ADD COLUMN classification text CHECK (classification IN ('consultation','lab','surgery','radiology','general','package')),
  ADD COLUMN department_id text,
  ADD COLUMN service_group_id uuid,
  ADD COLUMN linked_group_type text GENERATED ALWAYS AS ('Service Group'::text) STORED,
  ADD COLUMN insurance_minor integer CHECK (insurance_minor >= 0),
  ADD COLUMN gst_percent smallint CHECK (gst_percent IN (0,5,12,18)),
  ADD COLUMN revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  ADD FOREIGN KEY (facility_id,department_id) REFERENCES his.departments(facility_id,id),
  ADD FOREIGN KEY (facility_id,linked_group_type,service_group_id)
    REFERENCES his.administration_groups(facility_id,group_type,id);

CREATE INDEX services_catalogue_category ON his.services(facility_id,classification,code);
CREATE INDEX services_catalogue_department ON his.services(facility_id,department_id,code);
CREATE INDEX services_group_reference ON his.services(facility_id,linked_group_type,service_group_id);

GRANT INSERT (facility_id,id,code,name,classification,department_id,service_center_id,service_group_id,standard_minor,insurance_minor,gst_percent,active),
  UPDATE (code,name,classification,department_id,service_center_id,service_group_id,standard_minor,insurance_minor,gst_percent,active,revision)
  ON his.services TO his_runtime;

CREATE VIEW his.service_catalogue_audit AS
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  prior - ARRAY['created_ip','updated_ip','created_user','created_user_id','created_date','created_time',
    'updated_by_name','updated_user_id','updated_date','updated_time','created_at','updated_at','linked_group_type'] AS prior,
  after - ARRAY['created_ip','updated_ip','created_user','created_user_id','created_date','created_time',
    'updated_by_name','updated_user_id','updated_date','updated_time','created_at','updated_at','linked_group_type'] AS after
FROM his.z_services;
GRANT SELECT ON his.service_catalogue_audit TO his_runtime;

INSERT INTO his.role_permissions(role_id,permission)
SELECT r.id,p.permission FROM his.roles r
CROSS JOIN (VALUES ('admin.services.view'),('admin.services.write')) AS p(permission)
WHERE r.id='it-admin' AND r.facility_id IS NULL
ON CONFLICT DO NOTHING;
