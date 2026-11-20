INSERT INTO his.roles(id,name) VALUES ('it-admin','IT Admin') ON CONFLICT DO NOTHING;
INSERT INTO his.role_permissions(role_id,permission) VALUES
 ('it-admin','admin.masters.view'),
 ('it-admin','admin.departments.view'),
 ('it-admin','admin.departments.write'),
 ('it-admin','admin.service-centers.view'),
 ('it-admin','admin.service-centers.write')
ON CONFLICT DO NOTHING;
INSERT INTO his.service_centers(facility_id,code,name,type,location,active) SELECT v.* FROM (VALUES
 ('MAIN','SC-OPD','Main OPD Counter','Billing counter','Ground floor, Block A',true),
 ('MAIN','SC-LAB','Central Laboratory','Diagnostic','First floor, Block A',true),
 ('MAIN','SC-CSB','Cardiac Sciences Block','Clinical','Second floor, Block C',true),
 ('MAIN','SC-EXE','Executive Health Check Lounge','Billing counter','Third floor, Block A',false),
 ('BRANCH','SC-OPD','Branch OPD Counter','Billing counter','Ground floor',true)) v(facility_id,code,name,type,location,active)
 JOIN his.facilities f ON f.id=v.facility_id
ON CONFLICT (facility_id,code) DO NOTHING;

INSERT INTO his.role_permissions(role_id,permission) VALUES
 ('it-admin','admin.roles.manage'), ('it-admin','admin.audit.view'), ('it-admin','admin.configuration.manage')
ON CONFLICT DO NOTHING;

-- Hospital IT Admin can review OP records in their assigned facility.
INSERT INTO his.role_permissions(role_id,permission) VALUES
 ('it-admin','op.registration.view'),
 ('it-admin','patient.search'),
 ('it-admin','op.appointments.view'),
 ('it-admin','op.queue.view')
ON CONFLICT DO NOTHING;
