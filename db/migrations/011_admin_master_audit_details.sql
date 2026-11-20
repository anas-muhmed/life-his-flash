-- Extend the read projection while preserving all protected history rows.
-- Patient activity still exposes no UHID or patient snapshots.
CREATE OR REPLACE VIEW his.admin_audit_core AS
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object(
    'code',prior->>'code','name',prior->>'name','active',prior->'active',
    'type',prior->>'type','location',prior->>'location') END AS prior,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object(
    'code',after->>'code','name',after->>'name','active',after->'active',
    'type',after->>'type','location',after->>'location') END AS after
FROM his.z_service_centers
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object(
    'code',prior->>'code','name',prior->>'name','active',prior->'active','type',prior->>'type') END,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object(
    'code',after->>'code','name',after->>'name','active',after->'active','type',after->>'type',
    'mapping_changed',operation='UPDATE' AND ((prior->>'service_center_id') IS DISTINCT FROM (after->>'service_center_id'))) END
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
