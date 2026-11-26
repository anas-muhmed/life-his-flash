CREATE TABLE his.account_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  root_kind text UNIQUE,
  parent_id uuid REFERENCES his.account_groups(id) ON DELETE RESTRICT,
  code text NOT NULL CONSTRAINT account_group_code UNIQUE CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{1,15}$'),
  name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 120 AND name !~ '[[:cntrl:]]'),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  required_parent_active boolean GENERATED ALWAYS AS (CASE WHEN active THEN true END) STORED,
  CONSTRAINT account_group_root_shape CHECK (
    (root_kind IS NULL AND parent_id IS NOT NULL) OR
    (root_kind IS NOT NULL AND root_kind IN ('asset','liability','income','expense') AND parent_id IS NULL AND active)
  ),
  CONSTRAINT account_group_parent_not_self CHECK (id IS DISTINCT FROM parent_id),
  UNIQUE (id,active),
  CONSTRAINT account_group_active_parent FOREIGN KEY (parent_id,required_parent_active)
    REFERENCES his.account_groups(id,active) ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX account_group_sibling_name ON his.account_groups(parent_id, lower(name));
CREATE INDEX account_group_active_parent_lookup ON his.account_groups(parent_id, required_parent_active);

-- A new subgroup can only point to an already existing row. Parent links never
-- change, so a path to an existing root cannot become circular.
CREATE FUNCTION his.account_group_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.parent_id IS NOT NULL AND
        NOT EXISTS (SELECT 1 FROM his.account_groups WHERE id=NEW.parent_id) THEN
      RAISE EXCEPTION USING ERRCODE='23503', CONSTRAINT='account_group_parent_exists',
        MESSAGE='Account group parent must already exist.';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.root_kind IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE='23514', CONSTRAINT='account_group_root_locked',
      MESSAGE='System account groups cannot be changed.';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id OR NEW.root_kind IS DISTINCT FROM OLD.root_kind THEN
    RAISE EXCEPTION USING ERRCODE='23514', CONSTRAINT='account_group_parent_locked',
      MESSAGE='Account group parent links cannot be changed.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION his.account_group_guard() FROM PUBLIC;
CREATE TRIGGER account_group_guard BEFORE INSERT OR UPDATE OR DELETE ON his.account_groups
  FOR EACH ROW EXECUTE FUNCTION his.account_group_guard();

GRANT SELECT ON his.account_groups TO his_runtime;
GRANT INSERT (parent_id,code,name,active),UPDATE (code,name,active,revision) ON his.account_groups TO his_runtime;

INSERT INTO his.account_groups(root_kind,code,name)
VALUES ('asset','AST','Asset'),('liability','LIB','Liability'),('income','INC','Income'),('expense','EXP','Expense')
ON CONFLICT (root_kind) DO NOTHING;
