-- Test-only data. The fixture names and contact strings are manufactured.
INSERT INTO his.facilities VALUES
  ('MAIN', 'Ernakulam · Main Campus', 'Asia/Kolkata'),
  ('BRANCH', 'Synthetic Branch', 'Asia/Kolkata')
ON CONFLICT DO NOTHING;
INSERT INTO his.departments (facility_id,id,name,token_prefix) VALUES
  ('MAIN','D02','Cardiology','C'), ('MAIN','D01','General Medicine','M'),
  ('MAIN','D99','Inactive Demo Clinic','X'), ('BRANCH','D02','Cardiology','C')
ON CONFLICT DO NOTHING;
UPDATE his.departments SET active = false WHERE facility_id = 'MAIN' AND id = 'D99';
INSERT INTO his.employees(facility_id,id,department_id,display_name,designation,room,is_consultant,active) VALUES
  ('MAIN','DR01','D02','Dr. Arun Demo','Consultant · Cardiology','C-204',true,true),
  ('MAIN','DR12','D02','Dr. Leena Demo','Consultant · Cardiology','C-206',true,true),
  ('MAIN','DR02','D01','Dr. Neha Demo','Consultant · General Medicine','M-102',true,true),
  ('MAIN','DR99','D02','Dr. Inactive Demo','Consultant · Cardiology','C-000',true,false),
  ('BRANCH','DR01','D02','Dr. Dev Demo','Consultant · Cardiology','B-101',true,true)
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
INSERT INTO his.consultation_tariffs VALUES
  ('MAIN','DR01','VT1',80000),('MAIN','DR12','VT1',70000),
  ('MAIN','DR02','VT1',50000),('BRANCH','DR01','VT1',60000)
ON CONFLICT DO NOTHING;
INSERT INTO his.patients(facility_id,uhid,first_name,last_name,mobile,age_years,age_as_of,sex,category)
VALUES
  ('MAIN','LH-00-90001','Asha','Fixture','0000000001',42,'2026-01-01','Female','General'),
  ('MAIN','LH-00-90002','Ravi','Fixture','0000000001',48,'2026-01-01','Male','General'),
  ('BRANCH','LH-00-90003','Branch','Fixture','0000000001',32,'2026-01-01','Other','General')
ON CONFLICT (uhid) DO NOTHING;
