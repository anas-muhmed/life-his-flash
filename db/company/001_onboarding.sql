CREATE SCHEMA company;
REVOKE ALL ON SCHEMA company FROM PUBLIC;
CREATE TABLE company.operators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE company.sessions (
  token_hash text PRIMARY KEY,
  operator_id uuid NOT NULL REFERENCES company.operators,
  expires_at timestamptz NOT NULL
);
CREATE TABLE company.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  address text NOT NULL,
  site_name text NOT NULL,
  location text NOT NULL,
  contact_name text NOT NULL,
  contact_role text NOT NULL,
  phone text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK(status IN ('queued','provisioning','ready','activating','active','failed')),
  pending_action text CHECK(pending_action IN ('retry','activate')),
  requested_by uuid NOT NULL REFERENCES company.operators,
  created_at timestamptz NOT NULL DEFAULT now(),
  failure text,
  database_name text UNIQUE,
  runtime_login text UNIQUE,
  runtime_secret text NOT NULL DEFAULT replace(gen_random_uuid()::text,'-',''),
  CHECK(status NOT IN ('ready','activating','active') OR
    (database_name IS NOT NULL AND runtime_login IS NOT NULL))
);
CREATE UNIQUE INDEX company_customer_name_unique ON company.customers(lower(name));
CREATE TABLE company.memberships (
  login text PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES company.customers,
  kind text NOT NULL CHECK(kind IN ('admin','reception','fixture')),
  name text,
  password_hash text,
  CHECK(kind='fixture' OR (name IS NOT NULL AND password_hash IS NOT NULL))
);
CREATE UNIQUE INDEX company_initial_account_kind ON company.memberships(customer_id,kind) WHERE kind<>'fixture';
CREATE TABLE company.events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES company.customers,
  operator_id uuid NOT NULL REFERENCES company.operators,
  action text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

GRANT USAGE ON SCHEMA company TO company_app;
GRANT SELECT ON company.operators TO company_app;
GRANT SELECT, INSERT, DELETE ON company.sessions TO company_app;
GRANT SELECT ON company.customers TO company_app;
GRANT INSERT (code,name,address,site_name,location,contact_name,contact_role,phone,requested_by)
  ON company.customers TO company_app;
GRANT UPDATE (pending_action,requested_by) ON company.customers TO company_app;
GRANT SELECT(login,customer_id,kind) ON company.memberships TO company_app;
GRANT INSERT ON company.memberships TO company_app;
GRANT SELECT, INSERT ON company.events TO company_app;
