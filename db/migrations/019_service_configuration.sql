-- Existing records keep unspecified configuration until explicitly reviewed.
ALTER TABLE his.services
  ADD COLUMN service_category text CHECK (service_category IN ('profile','single')),
  ADD COLUMN applicable_gender text CHECK (applicable_gender IN ('Female','Male','Other')),
  ADD COLUMN cpt_code text CHECK (length(cpt_code) <= 64 AND cpt_code !~ '[[:cntrl:]]'),
  ADD COLUMN sort_order integer CHECK (sort_order >= 0),
  ADD COLUMN auto_processable boolean,
  ADD COLUMN send_to_patient boolean,
  ADD COLUMN is_external boolean;
GRANT INSERT (service_category,applicable_gender,cpt_code,sort_order,auto_processable,send_to_patient,is_external),
  UPDATE (service_category,applicable_gender,cpt_code,sort_order,auto_processable,send_to_patient,is_external)
  ON his.services TO his_runtime;
