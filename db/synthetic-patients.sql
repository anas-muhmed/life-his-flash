-- Manufactured patient fixtures for the existing integration labs.
INSERT INTO his.patients(facility_id,uhid,first_name,last_name,mobile,age_years,age_as_of,sex,category)
VALUES
  ('MAIN','LH-00-90001','Asha','Fixture','0000000001',42,'2026-01-01','Female','General'),
  ('MAIN','LH-00-90002','Ravi','Fixture','0000000001',48,'2026-01-01','Male','General'),
  ('BRANCH','LH-00-90003','Branch','Fixture','0000000001',32,'2026-01-01','Other','General')
ON CONFLICT (uhid) DO NOTHING;
