-- The protected hospital role is also provisioned on empty installations,
-- where the synthetic staff fixtures have not run yet.
INSERT INTO his.roles(id,name) VALUES ('it-admin','IT Admin') ON CONFLICT (id) DO NOTHING;

-- This is an explicit list of implemented hospital workflows. New features
-- require a reviewed grant. Department and OP routes retain their facility checks.
INSERT INTO his.role_permissions(role_id,permission)
SELECT r.id, grant_key.permission
FROM his.roles r
CROSS JOIN (VALUES
  ('dashboard.view'),
  ('op.registration.view'),('op.registration.create'),('patient.search'),
  ('op.queue.view'),('op.queue.manage'),
  ('op.appointments.view'),('op.appointments.book'),('op.appointments.cancel'),('op.appointments.check-in'),
  ('admin.service-centers.view'),('admin.service-centers.write'),
  ('admin.departments.view'),('admin.departments.write'),
  ('admin.configuration.manage'),('admin.audit.view'),('admin.roles.manage'),('admin.masters.view'),
  ('finance.account-groups.view'),('finance.account-groups.create'),('finance.account-groups.edit'),
  ('finance.ledgers.view'),('finance.ledgers.create'),('finance.ledgers.edit'),('finance.account-types.create')
) AS grant_key(permission)
WHERE r.id='it-admin' AND r.facility_id IS NULL
ON CONFLICT (role_id,permission) DO NOTHING;
