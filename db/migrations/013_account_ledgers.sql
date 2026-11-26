CREATE TABLE his.account_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 40 AND name !~ '[[:cntrl:]]')
);
CREATE UNIQUE INDEX account_type_name ON his.account_types(lower(name));
GRANT SELECT ON his.account_types TO his_runtime;
GRANT INSERT (name) ON his.account_types TO his_runtime;

CREATE TABLE his.ledgers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES his.account_groups(id) ON DELETE RESTRICT,
  account_type_id uuid NOT NULL REFERENCES his.account_types(id) ON DELETE RESTRICT,
  code text NOT NULL CONSTRAINT account_ledger_code UNIQUE CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{1,15}$'),
  name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 120 AND name !~ '[[:cntrl:]]'),
  address text NOT NULL DEFAULT '' CHECK (length(address) <= 500),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  required_group_active boolean GENERATED ALWAYS AS (CASE WHEN active THEN true END) STORED,
  CONSTRAINT account_ledger_active_group FOREIGN KEY (group_id,required_group_active)
    REFERENCES his.account_groups(id,active) ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX account_ledger_name ON his.ledgers(lower(name));
CREATE INDEX account_ledger_group_lookup ON his.ledgers(group_id,required_group_active);
CREATE INDEX account_ledger_type_lookup ON his.ledgers(account_type_id);
GRANT SELECT ON his.ledgers TO his_runtime;
GRANT INSERT (group_id,account_type_id,code,name,address,active),
  UPDATE (group_id,account_type_id,code,name,address,active,revision) ON his.ledgers TO his_runtime;
