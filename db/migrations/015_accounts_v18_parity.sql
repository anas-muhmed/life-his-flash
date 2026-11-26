ALTER TABLE his.account_groups ADD COLUMN report_order integer CHECK (report_order >= 0);
ALTER TABLE his.ledgers
  ADD COLUMN report_order integer CHECK (report_order >= 0),
  ADD COLUMN main_ledger boolean NOT NULL DEFAULT false,
  ADD COLUMN pan text NOT NULL DEFAULT '' CHECK (pan = '' OR pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  ADD COLUMN gstin text NOT NULL DEFAULT '' CHECK (gstin = '' OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  ADD COLUMN bank_account text NOT NULL DEFAULT '' CHECK (bank_account = '' OR bank_account ~ '^[0-9]{9,18}$'),
  ADD COLUMN ifsc text NOT NULL DEFAULT '' CHECK (ifsc = '' OR ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  ADD CONSTRAINT ledger_bank_pair CHECK ((bank_account = '') = (ifsc = '')),
  ADD CONSTRAINT ledger_pan_gst_match CHECK (pan = '' OR gstin = '' OR substring(gstin FROM 3 FOR 10) = pan);
GRANT UPDATE (parent_id,report_order),INSERT(report_order) ON his.account_groups TO his_runtime;
GRANT INSERT (report_order,main_ledger,pan,gstin,bank_account,ifsc),
  UPDATE (report_order,main_ledger,pan,gstin,bank_account,ifsc) ON his.ledgers TO his_runtime;

-- Acquire the chart lock before taking row locks. Concurrent moves then see
-- the committed hierarchy, even when they change different group rows.
CREATE FUNCTION his.lock_account_tree() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION 'Chart hierarchy writes require READ COMMITTED' USING ERRCODE='0A000';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('lifehis:account-groups'));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION his.lock_account_tree() FROM PUBLIC;
CREATE TRIGGER account_tree_lock BEFORE INSERT OR UPDATE OR DELETE ON his.account_groups
  FOR EACH STATEMENT EXECUTE FUNCTION his.lock_account_tree();

CREATE OR REPLACE FUNCTION his.account_group_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.parent_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM his.account_groups WHERE id=NEW.parent_id) THEN
      RAISE EXCEPTION USING ERRCODE='23503', CONSTRAINT='account_group_parent_exists',
        MESSAGE='Account group parent must already exist.';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.root_kind IS NOT NULL OR (TG_OP='UPDATE' AND NEW.root_kind IS DISTINCT FROM OLD.root_kind) THEN
    RAISE EXCEPTION USING ERRCODE='23514', CONSTRAINT='account_group_root_locked',
      MESSAGE='System account groups cannot be changed.';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id AND EXISTS (
    WITH RECURSIVE ancestors(id,parent_id) AS (
      SELECT g.id,g.parent_id FROM his.account_groups g WHERE g.id=NEW.parent_id
      UNION
      SELECT g.id,g.parent_id FROM his.account_groups g JOIN ancestors a ON g.id=a.parent_id
    )
    SELECT 1 FROM ancestors WHERE id=OLD.id
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514', CONSTRAINT='account_group_cycle',
      MESSAGE='A group cannot be placed under itself or one of its descendants.';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION his.audit_snapshot(source text, row_value jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT CASE WHEN source='patients' THEN
    jsonb_build_object('id',row_value->'id','facility_id',row_value->'facility_id','uhid',row_value->'uhid')
  WHEN source='ledgers' THEN
    row_value - ARRAY['pan','gstin','bank_account','ifsc','address']
  ELSE row_value - ARRAY['password_hash','token_hash','body_hash','booking_key','command_key'] END
$$;

CREATE TABLE his.account_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  format text NOT NULL CHECK (format IN ('pdf','xlsx'))
);
GRANT INSERT(format) ON his.account_exports TO his_runtime;

-- Account Type choices supplied by the V18 Accounts screen.
INSERT INTO his.account_types(name) VALUES
  ('Asset'),
  ('Bank'),
  ('Cash'),
  ('Control Account'),
  ('Cost of Sale'),
  ('Current Assets'),
  ('Current Liabilities'),
  ('Depreciation'),
  ('Expense'),
  ('Equity'),
  ('Fixed Assets'),
  ('Income'),
  ('Interest Expense'),
  ('Input Tax'),
  ('Inventory'),
  ('Investment'),
  ('Liability'),
  ('Long Term Debt'),
  ('Man Power Cost'),
  ('Miscellaneous Income'),
  ('Operating Income'),
  ('Other Expenditure'),
  ('Other Income'),
  ('Output Tax'),
  ('Creditors'),
  ('Petty Cash'),
  ('Purchase'),
  ('Receivables'),
  ('Reserves and Surplus'),
  ('Sales'),
  ('Selling / Admin Expense'),
  ('Short Term Debt'),
  ('Statutory Liability'),
  ('Employees'),
  ('Stock'),
  ('Tax'),
  ('TDS')
ON CONFLICT (lower(name)) DO NOTHING;
