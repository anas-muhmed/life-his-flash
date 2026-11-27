CREATE TABLE his.administration_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id text NOT NULL REFERENCES his.facilities(id),
  group_type text NOT NULL CHECK (group_type IN ('Billing Group','Service Group','Drug Group')),
  code text NOT NULL CHECK (length(code) BETWEEN 2 AND 16 AND code ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120 AND name = btrim(name) AND name !~ '[[:cntrl:]]'),
  parent_id uuid,
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  op_income_id uuid REFERENCES his.ledgers(id),
  ip_income_id uuid REFERENCES his.ledgers(id),
  op_discount_id uuid REFERENCES his.ledgers(id),
  ip_discount_id uuid REFERENCES his.ledgers(id),
  required_parent_active boolean GENERATED ALWAYS AS (CASE WHEN active THEN true END) STORED,
  CONSTRAINT administration_group_code UNIQUE (facility_id,code),
  UNIQUE (facility_id,group_type,id),
  UNIQUE (facility_id,group_type,id,active),
  CONSTRAINT administration_group_billing_root CHECK (group_type <> 'Billing Group' OR parent_id IS NULL),
  CONSTRAINT administration_group_parent_not_self CHECK (id IS DISTINCT FROM parent_id),
  CONSTRAINT administration_group_parent FOREIGN KEY (facility_id,group_type,parent_id)
    REFERENCES his.administration_groups(facility_id,group_type,id),
  CONSTRAINT administration_group_active_parent FOREIGN KEY (facility_id,group_type,parent_id,required_parent_active)
    REFERENCES his.administration_groups(facility_id,group_type,id,active) ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX administration_group_sibling_name
  ON his.administration_groups(facility_id,group_type,parent_id,lower(name)) NULLS NOT DISTINCT;

CREATE FUNCTION his.lock_administration_groups() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION 'Group hierarchy writes require READ COMMITTED' USING ERRCODE='0A000';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('lifehis:administration-groups'));
  RETURN NULL;
END $$;

CREATE FUNCTION his.guard_administration_group_parent() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.parent_id IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM his.administration_groups g
    WHERE g.id=NEW.parent_id AND g.facility_id=NEW.facility_id AND g.group_type=NEW.group_type
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23503', CONSTRAINT='administration_group_parent',
      MESSAGE='Parent must already exist in the same facility and group type.';
  END IF;
  IF EXISTS (
    WITH RECURSIVE ancestors(id,parent_id) AS (
      SELECT g.id,g.parent_id FROM his.administration_groups g WHERE g.id=NEW.parent_id
      UNION
      SELECT g.id,g.parent_id FROM his.administration_groups g JOIN ancestors a ON g.id=a.parent_id
    )
    SELECT 1 FROM ancestors WHERE id=NEW.id
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514', CONSTRAINT='administration_group_cycle',
      MESSAGE='A group cannot be placed under itself or one of its descendants.';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION his.lock_administration_groups(),his.guard_administration_group_parent() FROM PUBLIC;
CREATE TRIGGER administration_group_tree_lock BEFORE INSERT OR UPDATE OR DELETE ON his.administration_groups
  FOR EACH STATEMENT EXECUTE FUNCTION his.lock_administration_groups();
CREATE TRIGGER administration_group_guard BEFORE INSERT OR UPDATE OF parent_id,group_type ON his.administration_groups
  FOR EACH ROW EXECUTE FUNCTION his.guard_administration_group_parent();

-- Project just the fields used by Group Master. Discount candidates follow the
-- supplied V18 convention. The actual ledger selection is always explicit.
CREATE VIEW his.administration_group_ledger_options AS
WITH RECURSIVE chart AS (
  SELECT id,root_kind,ARRAY[name] AS path FROM his.account_groups WHERE parent_id IS NULL
  UNION ALL
  SELECT g.id,c.root_kind,c.path||g.name FROM his.account_groups g JOIN chart c ON c.id=g.parent_id
)
SELECT l.id,l.code,l.name,l.active,array_to_string(c.path,' › ') AS path,
  c.root_kind='income' AS income,
  (l.name ~* 'discount|concession|rebate' OR array_to_string(c.path,' › ') ~* 'discount|concession|rebate') AS discount
FROM his.ledgers l JOIN chart c ON c.id=l.group_id;

GRANT SELECT ON his.administration_groups,his.administration_group_ledger_options TO his_runtime;
GRANT INSERT (facility_id,group_type,code,name,parent_id,active,op_income_id,ip_income_id,op_discount_id,ip_discount_id),
  UPDATE (group_type,code,name,parent_id,active,revision,op_income_id,ip_income_id,op_discount_id,ip_discount_id)
  ON his.administration_groups TO his_runtime;

CREATE VIEW his.administration_group_audit AS
SELECT facility_id,occurred_at,event_id,source_table,operation,actor_name,actor_id,record_id,
  CASE WHEN prior IS NOT NULL THEN jsonb_build_object(
    'code',prior->'code','name',prior->'name','type',prior->'group_type','active',prior->'active',
    'parent_id',prior->'parent_id','op_income_id',prior->'op_income_id','ip_income_id',prior->'ip_income_id',
    'op_discount_id',prior->'op_discount_id','ip_discount_id',prior->'ip_discount_id') END AS prior,
  CASE WHEN after IS NOT NULL THEN jsonb_build_object(
    'code',after->'code','name',after->'name','type',after->'group_type','active',after->'active',
    'parent_id',after->'parent_id','op_income_id',after->'op_income_id','ip_income_id',after->'ip_income_id',
    'op_discount_id',after->'op_discount_id','ip_discount_id',after->'ip_discount_id') END AS after
FROM his.z_administration_groups;
GRANT SELECT ON his.administration_group_audit TO his_runtime;

INSERT INTO his.role_permissions(role_id,permission)
SELECT r.id,p.permission FROM his.roles r
CROSS JOIN (VALUES ('admin.groups.view'),('admin.groups.write')) AS p(permission)
WHERE r.id='it-admin' AND r.facility_id IS NULL
ON CONFLICT (role_id,permission) DO NOTHING;
