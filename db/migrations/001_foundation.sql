CREATE SCHEMA his;
REVOKE ALL ON SCHEMA his FROM PUBLIC;

CREATE TABLE his.facilities (
  id text PRIMARY KEY,
  name text NOT NULL,
  time_zone text NOT NULL
);

CREATE TABLE his.departments (
  facility_id text NOT NULL REFERENCES his.facilities,
  id text NOT NULL,
  name text NOT NULL,
  token_prefix text NOT NULL CHECK (token_prefix ~ '^[A-Z]{1,3}$'),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (facility_id, id)
);

CREATE TABLE his.employees (
  facility_id text NOT NULL REFERENCES his.facilities,
  id text NOT NULL,
  department_id text,
  display_name text NOT NULL,
  designation text NOT NULL,
  room text,
  is_consultant boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  CHECK (NOT is_consultant OR department_id IS NOT NULL),
  PRIMARY KEY (facility_id, id),
  UNIQUE (facility_id, department_id, id),
  FOREIGN KEY (facility_id, department_id) REFERENCES his.departments (facility_id, id)
);

CREATE TABLE his.staff_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id text NOT NULL,
  employee_id text NOT NULL,
  login text NOT NULL UNIQUE CHECK (login = lower(login)),
  password_hash text NOT NULL,
  UNIQUE (facility_id, employee_id),
  FOREIGN KEY (facility_id, employee_id) REFERENCES his.employees (facility_id, id)
);

CREATE TABLE his.roles (
  id text PRIMARY KEY,
  name text NOT NULL
);
CREATE TABLE his.role_permissions (
  role_id text NOT NULL REFERENCES his.roles,
  permission text NOT NULL,
  PRIMARY KEY (role_id, permission)
);
CREATE TABLE his.employee_roles (
  facility_id text NOT NULL,
  employee_id text NOT NULL,
  role_id text NOT NULL REFERENCES his.roles,
  FOREIGN KEY (facility_id, employee_id) REFERENCES his.employees (facility_id, id),
  PRIMARY KEY (facility_id, employee_id, role_id)
);

CREATE TABLE his.staff_sessions (
  token_hash text PRIMARY KEY,
  identity_id uuid NOT NULL REFERENCES his.staff_identities,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > issued_at)
);

CREATE TABLE his.services (
  facility_id text NOT NULL REFERENCES his.facilities,
  id text NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  standard_minor integer NOT NULL CHECK (standard_minor >= 0),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (facility_id, id),
  UNIQUE (facility_id, code)
);
CREATE TABLE his.visit_types (
  id text PRIMARY KEY,
  name text NOT NULL
);
CREATE TABLE his.consultation_tariffs (
  facility_id text NOT NULL,
  consultant_id text NOT NULL,
  visit_type_id text NOT NULL REFERENCES his.visit_types,
  amount_minor integer NOT NULL CHECK (amount_minor >= 0),
  PRIMARY KEY (facility_id, consultant_id, visit_type_id),
  FOREIGN KEY (facility_id, consultant_id) REFERENCES his.employees (facility_id, id)
);

CREATE TABLE his.patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id text NOT NULL REFERENCES his.facilities,
  uhid text NOT NULL UNIQUE,
  first_name text NOT NULL CHECK (length(btrim(first_name)) BETWEEN 1 AND 80),
  last_name text NOT NULL CHECK (length(last_name) <= 80),
  display_name text GENERATED ALWAYS AS (btrim(first_name || ' ' || last_name)) STORED,
  mobile text NOT NULL CHECK (mobile ~ '^[0-9]{10}$'),
  age_years smallint NOT NULL CHECK (age_years BETWEEN 0 AND 130),
  age_as_of date NOT NULL,
  birth_date date CHECK (birth_date <= age_as_of),
  sex text NOT NULL CHECK (sex IN ('Female', 'Male', 'Other')),
  address text NOT NULL DEFAULT '' CHECK (length(address) <= 240),
  category text NOT NULL CHECK (category IN ('General', 'Senior citizen', 'Staff', 'Corporate', 'BPL / Scheme')),
  blood_group text CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (facility_id, id)
);
CREATE SEQUENCE his.uhid_number AS bigint START 4822;
CREATE SEQUENCE his.op_token_number AS bigint START 1;

CREATE TABLE his.encounters (
  facility_id text NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL,
  department_id text NOT NULL,
  consultant_id text NOT NULL,
  service_day date NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  opened_by text NOT NULL,
  FOREIGN KEY (facility_id, patient_id) REFERENCES his.patients (facility_id, id),
  FOREIGN KEY (facility_id, department_id, consultant_id) REFERENCES his.employees (facility_id, department_id, id),
  FOREIGN KEY (facility_id, opened_by) REFERENCES his.employees (facility_id, id),
  UNIQUE (facility_id, id, service_day)
);

CREATE TABLE his.op_visits (
  facility_id text NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id uuid NOT NULL UNIQUE,
  service_day date NOT NULL,
  visit_mode text NOT NULL CHECK (visit_mode IN ('Walk-in', 'Appointment', 'Teleconsult', 'Emergency')),
  FOREIGN KEY (facility_id, encounter_id, service_day) REFERENCES his.encounters (facility_id, id, service_day),
  UNIQUE (facility_id, id, service_day)
);

CREATE TABLE his.op_tokens (
  facility_id text NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL UNIQUE,
  service_day date NOT NULL,
  code text NOT NULL CHECK (code ~ '^[A-Z]{1,3}-[0-9]+$'),
  status text NOT NULL DEFAULT 'Waiting' CHECK (status = 'Waiting'),
  issued_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (facility_id, visit_id, service_day) REFERENCES his.op_visits (facility_id, id, service_day),
  UNIQUE (facility_id, service_day, code),
  UNIQUE (facility_id, id)
);

CREATE TABLE his.registration_commands (
  facility_id text NOT NULL,
  employee_id text NOT NULL,
  command_key uuid NOT NULL,
  body_hash text NOT NULL CHECK (length(body_hash) = 64),
  token_id uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (facility_id, employee_id, command_key),
  FOREIGN KEY (facility_id, employee_id) REFERENCES his.employees (facility_id, id),
  FOREIGN KEY (facility_id, token_id) REFERENCES his.op_tokens (facility_id, id)
);

CREATE TABLE his.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  facility_id text NOT NULL,
  actor_id text NOT NULL,
  action text NOT NULL CHECK (action = 'op.registration.created'),
  resource_id uuid NOT NULL REFERENCES his.patients (id),
  correlation_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (facility_id, resource_id) REFERENCES his.patients (facility_id, id),
  FOREIGN KEY (facility_id, actor_id) REFERENCES his.employees (facility_id, id),
  UNIQUE (action, resource_id)
);

CREATE FUNCTION his.registration_context(site text, department text, consultant text)
RETURNS TABLE(day text, year text, token_prefix text)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, his
AS $$
  SELECT (transaction_timestamp() AT TIME ZONE f.time_zone)::date::text,
         to_char(transaction_timestamp() AT TIME ZONE f.time_zone, 'YY'),
         d.token_prefix
  FROM his.facilities f
  JOIN his.departments d ON d.facility_id = f.id
  JOIN his.employees e ON (e.facility_id, e.department_id) = (d.facility_id, d.id)
  WHERE f.id = site AND d.id = department AND e.id = consultant AND d.active AND e.active AND e.is_consultant
  FOR SHARE OF f, d, e
$$;
REVOKE ALL ON FUNCTION his.registration_context(text, text, text) FROM PUBLIC;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'his_runtime') THEN
    CREATE ROLE his_runtime NOLOGIN;
  END IF;
END
$$;
GRANT USAGE ON SCHEMA his TO his_runtime;
GRANT EXECUTE ON FUNCTION his.registration_context(text, text, text) TO his_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA his TO his_runtime;
GRANT INSERT ON his.staff_sessions, his.patients, his.encounters, his.op_visits, his.op_tokens, his.registration_commands, his.audit_events TO his_runtime;
GRANT UPDATE (revoked_at) ON his.staff_sessions TO his_runtime;
GRANT UPDATE (token_id) ON his.registration_commands TO his_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA his TO his_runtime;
