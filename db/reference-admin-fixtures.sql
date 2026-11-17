INSERT INTO his.service_centers(facility_id,code,name,type,location,active) VALUES
 ('MAIN','SC-CAS','Casualty / Emergency','Billing counter','Ground floor, Block B',true),
 ('MAIN','SC-RAD','Radiology Wing','Diagnostic','Lower ground, Block B',true),
 ('MAIN','SC-IPB','IP Billing Desk','Billing counter','First floor, Block C',true),
 ('MAIN','SC-PHA','Pharmacy Counter','Pharmacy','Ground floor, Block A',true)
ON CONFLICT (facility_id,code) DO NOTHING;

-- Existing synthetic records with a matching source ID and label.
UPDATE his.departments d SET service_center_id=c.id
FROM his.service_centers c
WHERE d.facility_id='MAIN' AND c.facility_id=d.facility_id AND c.active
  AND d.service_center_id IS NULL
  AND ((d.id='D01' AND d.name='General Medicine' AND c.code='SC-OPD')
    OR (d.id='D02' AND d.name='Cardiology' AND c.code='SC-CSB'));
UPDATE his.services s SET service_center_id=c.id
FROM his.service_centers c
WHERE s.facility_id='MAIN' AND c.facility_id=s.facility_id AND c.active
  AND s.service_center_id IS NULL AND c.code='SC-OPD'
  AND ((s.id='S001' AND s.code='CON001') OR (s.id='S041' AND s.code='REG001'));
