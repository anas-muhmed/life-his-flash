-- Retain all legacy classifications. v16 adds valid choices for future writes.
ALTER TABLE his.service_centers DROP CONSTRAINT service_centers_type_check,
  ADD CONSTRAINT service_centers_type_check CHECK(type IN (
    'Billing counter','Diagnostic','Clinical','Pharmacy','Front Office & Reception',
    'Billing Counter / Cashier','Outpatient Department (OPD)','Nursing Ward / Inpatient Unit',
    'Emergency / Casualty','Laboratory & Diagnostics','Radiology / Imaging','Pharmacy Counter','Administration & Support'));
ALTER TABLE his.departments DROP CONSTRAINT departments_type_check,
  ADD CONSTRAINT departments_type_check CHECK(type IN ('Clinical','Diagnostic','Non-clinical','Non-Clinical'));

CREATE TABLE his.hospital_settings (
  facility_id text PRIMARY KEY REFERENCES his.facilities,
  display_name text CHECK(length(display_name) BETWEEN 1 AND 120),
  follow_up_days integer NOT NULL DEFAULT 14 CHECK(follow_up_days BETWEEN 1 AND 365),
  revision integer NOT NULL DEFAULT 1
);
SELECT his.audit_provision('his.hospital_settings',true);

-- Facility-owned presentation overrides and custom manual visit types. Existing
-- tariff FKs and built-in visit type identifiers remain unchanged.
CREATE TABLE his.hospital_visit_types (
  facility_id text NOT NULL REFERENCES his.facilities,
  id text NOT NULL,
  code text NOT NULL CHECK(code ~ '^[A-Z0-9][A-Z0-9-]{1,15}$'),
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  description text NOT NULL CHECK(length(description)<=240),
  color text NOT NULL CHECK(color IN ('teal','emerald','amber','violet','slate')),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1,
  builtin_id text REFERENCES his.visit_types,
  PRIMARY KEY (facility_id,id),
  UNIQUE (facility_id,code),
  CHECK (builtin_id IS NULL OR (id=builtin_id AND active AND
    (builtin_id,code) IN (('VT1','NEW'),('VT2','FUP'),('VT3','REV')))),
  CHECK (builtin_id IS NOT NULL OR (id LIKE 'manual-%' AND code NOT IN ('NEW','FUP','REV')))
);
SELECT his.audit_provision('his.hospital_visit_types',true);

CREATE TABLE his.soap_templates (
  facility_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  department_id text NOT NULL,
  consultant_id text,
  section text NOT NULL CHECK(section IN ('Chief Complaints','History of Present Illness','Medication History','Surgical History')),
  priority integer NOT NULL CHECK(priority BETWEEN 1 AND 9),
  template_text text NOT NULL CHECK(length(template_text) BETWEEN 1 AND 1500),
  is_default boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY(facility_id,id),
  FOREIGN KEY (facility_id,department_id) REFERENCES his.departments,
  FOREIGN KEY (facility_id,department_id,consultant_id) REFERENCES his.employees(facility_id,department_id,id)
);
CREATE UNIQUE INDEX soap_one_active_default ON his.soap_templates(facility_id,department_id,coalesce(consultant_id,''),section)
  WHERE is_default AND active;
SELECT his.audit_provision('his.soap_templates',true);

CREATE TABLE his.opd_schedule_templates (
  facility_id text NOT NULL,
  consultant_id text NOT NULL,
  weekdays smallint[] NOT NULL CHECK (weekdays <@ ARRAY[0,1,2,3,4,5,6]::smallint[]),
  morning_start time NOT NULL,
  morning_tokens integer NOT NULL CHECK(morning_tokens BETWEEN 1 AND 100),
  evening_start time,
  evening_tokens integer NOT NULL CHECK(evening_tokens BETWEEN 0 AND 100),
  slot_minutes integer NOT NULL CHECK(slot_minutes IN (10,15,20,30)),
  revision integer NOT NULL DEFAULT 1,
  CHECK((evening_start IS NULL)=(evening_tokens=0)),
  PRIMARY KEY (facility_id,consultant_id),
  FOREIGN KEY (facility_id,consultant_id) REFERENCES his.employees
);
SELECT his.audit_provision('his.opd_schedule_templates',true);

GRANT SELECT ON his.hospital_settings,his.hospital_visit_types,
  his.soap_templates,his.opd_schedule_templates TO his_runtime;
GRANT INSERT (facility_id,display_name,follow_up_days),UPDATE (display_name,follow_up_days,revision)
  ON his.hospital_settings TO his_runtime;
GRANT INSERT (facility_id,id,code,name,description,color,active,builtin_id),UPDATE (code,name,description,color,active,revision)
  ON his.hospital_visit_types TO his_runtime;
GRANT INSERT (facility_id,department_id,consultant_id,section,priority,template_text,is_default,active),
  UPDATE (department_id,consultant_id,section,priority,template_text,is_default,active,revision) ON his.soap_templates TO his_runtime;
GRANT INSERT (facility_id,consultant_id,weekdays,morning_start,morning_tokens,evening_start,evening_tokens,slot_minutes),
  UPDATE (weekdays,morning_start,morning_tokens,evening_start,evening_tokens,slot_minutes,revision) ON his.opd_schedule_templates TO his_runtime;

-- Omit template text and any potential sensitive values from the audit feed.
CREATE VIEW his.admin_audit_feed AS
SELECT * FROM his.admin_audit_core
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object('display_name',prior->'display_name','follow_up_days',prior->'follow_up_days') END,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object('display_name',after->'display_name','follow_up_days',after->'follow_up_days') END
FROM his.z_hospital_settings
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object('code',prior->'code','name',prior->'name','active',prior->'active') END,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object('code',after->'code','name',after->'name','active',after->'active') END
FROM his.z_hospital_visit_types
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object('section',prior->'section','priority',prior->'priority','active',prior->'active','is_default',prior->'is_default') END,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object('section',after->'section','priority',after->'priority','active',after->'active','is_default',after->'is_default') END
FROM his.z_soap_templates
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object('weekdays',prior->'weekdays','slot_minutes',prior->'slot_minutes','morning_start',prior->'morning_start','morning_tokens',prior->'morning_tokens','evening_start',prior->'evening_start','evening_tokens',prior->'evening_tokens') END,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object('weekdays',after->'weekdays','slot_minutes',after->'slot_minutes','morning_start',after->'morning_start','morning_tokens',after->'morning_tokens','evening_start',after->'evening_start','evening_tokens',after->'evening_tokens') END
FROM his.z_opd_schedule_templates
UNION ALL
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object('availability',prior->'availability') END,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object('availability',after->'availability') END
FROM his.z_consultant_days;
GRANT SELECT ON his.admin_audit_feed TO his_runtime;

-- V16 duration choices generate times at five-minute boundaries. Existing slot
-- rows and all scheduling keys remain valid under the expanded check.
ALTER TABLE his.schedule_slots DROP CONSTRAINT schedule_slots_slot_time_check,
  ADD CONSTRAINT schedule_slots_slot_time_check CHECK(
    extract(minute FROM slot_time)::integer % 5=0 AND extract(second FROM slot_time)=0 AND slot_time<time '24:00');
GRANT INSERT (facility_id,consultant_id,service_day,availability),UPDATE (availability)
  ON his.consultant_days TO his_runtime;
GRANT INSERT (facility_id,consultant_id,service_day,slot_time) ON his.schedule_slots TO his_runtime;
