-- Test-only data. The fixture names and contact strings are manufactured.
INSERT INTO his.facilities SELECT * FROM (VALUES
  ('MAIN', 'Ernakulam · Main Campus', 'Asia/Kolkata'),
  ('BRANCH', 'Synthetic Branch', 'Asia/Kolkata')) v(facility_id,name,time_zone)
WHERE v.facility_id='MAIN' OR current_setting('lifehis.single_site_fixtures',true) IS DISTINCT FROM 'on'
ON CONFLICT DO NOTHING;
INSERT INTO his.tariff_groups(facility_id,code,name,sort_order)
SELECT f.id,g.code,g.name,g.position FROM his.facilities f
CROSS JOIN (VALUES ('GENERAL','General',1),('DELUXE','Deluxe',2),('AC','AC',3)) g(code,name,position)
ON CONFLICT(facility_id,code) DO NOTHING;
INSERT INTO his.departments (facility_id,id,name,token_prefix) SELECT * FROM (VALUES
  ('MAIN','D02','Cardiology','C'), ('MAIN','D01','General Medicine','M'),
  ('MAIN','D99','Inactive Demo Clinic','X'), ('BRANCH','D02','Cardiology','C')) v(facility_id,id,name,token_prefix)
WHERE v.facility_id='MAIN' OR current_setting('lifehis.single_site_fixtures',true) IS DISTINCT FROM 'on'
ON CONFLICT DO NOTHING;
UPDATE his.departments SET active = false WHERE facility_id = 'MAIN' AND id = 'D99';
INSERT INTO his.employees(facility_id,id,department_id,display_name,designation,room,is_consultant,active) SELECT * FROM (VALUES
  ('MAIN','DR01','D02','Dr. Arun Demo','Consultant · Cardiology','C-204',true,true),
  ('MAIN','DR12','D02','Dr. Leena Demo','Consultant · Cardiology','C-206',true,true),
  ('MAIN','DR02','D01','Dr. Neha Demo','Consultant · General Medicine','M-102',true,true),
  ('MAIN','DR99','D02','Dr. Inactive Demo','Consultant · Cardiology','C-000',true,false),
  ('BRANCH','DR01','D02','Dr. Dev Demo','Consultant · Cardiology','B-101',true,true))
  v(facility_id,id,department_id,display_name,designation,room,is_consultant,active)
WHERE v.facility_id='MAIN' OR current_setting('lifehis.single_site_fixtures',true) IS DISTINCT FROM 'on'
ON CONFLICT DO NOTHING;
INSERT INTO his.roles VALUES
  ('registration','OP Receptionist'), ('queue-observer','Queue Observer'), ('master-reviewer','Master Reviewer')
ON CONFLICT DO NOTHING;
INSERT INTO his.role_permissions VALUES
  ('registration','op.registration.view'), ('registration','op.registration.create'),
  ('registration','patient.search'), ('registration','op.queue.view'),
  ('queue-observer','op.queue.view'), ('master-reviewer','admin.masters.view')
ON CONFLICT DO NOTHING;
INSERT INTO his.services (facility_id,id,code,name,standard_minor)
SELECT f.id, x.id, x.code, x.name, x.amount FROM his.facilities f
CROSS JOIN (VALUES ('S001','CON001','Consultation Charge',80000),('S041','REG001','New Patient Registration Fee',10000))
  x(id,code,name,amount)
ON CONFLICT DO NOTHING;
INSERT INTO his.visit_types VALUES ('VT1','New Visit'),('VT2','Follow-up Visit'),('VT3','Revisit')
ON CONFLICT DO NOTHING;
INSERT INTO his.consultation_tariffs SELECT * FROM (VALUES
  ('MAIN','DR01','VT1',80000),('MAIN','DR12','VT1',70000),
  ('MAIN','DR02','VT1',50000),('BRANCH','DR01','VT1',60000)) v(facility_id,consultant_id,visit_type_id,amount)
WHERE v.facility_id='MAIN' OR current_setting('lifehis.single_site_fixtures',true) IS DISTINCT FROM 'on'
ON CONFLICT DO NOTHING;
