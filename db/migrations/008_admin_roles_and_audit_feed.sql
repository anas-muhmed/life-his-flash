-- Null scope marks existing platform-owned hospital templates. Hospital APIs only
-- manage scoped roles and leave the templates and existing assignments in place.
ALTER TABLE his.roles ADD COLUMN facility_id text REFERENCES his.facilities,
  ADD COLUMN active boolean NOT NULL DEFAULT true,
  ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN revision integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX hospital_role_names ON his.roles(facility_id, lower(name)) WHERE facility_id IS NOT NULL;
ALTER TABLE his.role_permissions ADD COLUMN facility_id text REFERENCES his.facilities;

CREATE FUNCTION his.scope_hospital_role() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE scope text;
BEGIN
  SELECT r.facility_id INTO scope FROM his.roles r WHERE r.id=NEW.role_id;
  IF TG_TABLE_NAME='role_permissions' THEN
    NEW.facility_id := scope;
  ELSIF scope IS NOT NULL AND scope IS DISTINCT FROM NEW.facility_id THEN
    RAISE EXCEPTION 'Role belongs to another facility' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER scope_role_permission BEFORE INSERT OR UPDATE ON his.role_permissions
  FOR EACH ROW EXECUTE FUNCTION his.scope_hospital_role();
CREATE TRIGGER scope_employee_role BEFORE INSERT OR UPDATE ON his.employee_roles
  FOR EACH ROW EXECUTE FUNCTION his.scope_hospital_role();
REVOKE ALL ON FUNCTION his.scope_hospital_role() FROM PUBLIC;

GRANT SELECT ON his.roles,his.staff_identities TO his_runtime;
GRANT INSERT (id,name,facility_id,description) ON his.roles TO his_runtime;
GRANT UPDATE (name,description,active,revision) ON his.roles TO his_runtime;
GRANT INSERT(role_id,permission),DELETE ON his.role_permissions TO his_runtime;
GRANT INSERT(facility_id,employee_id,role_id),DELETE ON his.employee_roles TO his_runtime;

INSERT INTO his.role_permissions(role_id,permission)
SELECT id,p FROM his.roles CROSS JOIN unnest(ARRAY['admin.roles.manage','admin.audit.view','admin.configuration.manage']) p
WHERE id='it-admin' ON CONFLICT DO NOTHING;

-- Approved projections only. Patient activity deliberately exposes a record ID,
-- action and actor; UHID and before/after patient details are excluded.
CREATE VIEW his.admin_audit_core AS
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  jsonb_build_object('code',prior->>'code','name',prior->>'name','active',prior->'active') AS prior,
  jsonb_build_object('code',after->>'code','name',after->>'name','active',after->'active') AS after
FROM his.z_service_centers
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  jsonb_build_object('code',prior->>'code','name',prior->>'name','active',prior->'active'),
  jsonb_build_object('code',after->>'code','name',after->>'name','active',after->'active')
FROM his.z_departments
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,NULL,NULL
FROM his.z_patients
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  jsonb_build_object('name',prior->>'name','active',prior->'active'),
  jsonb_build_object('name',after->>'name','active',after->'active')
FROM his.z_roles
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object('permission',prior->>'permission') END,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object('permission',after->>'permission') END
FROM his.z_role_permissions
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,NULL,NULL
FROM his.z_employee_roles;

