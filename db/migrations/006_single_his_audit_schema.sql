-- Move in place: PostgreSQL preserves table/function OIDs, grants and trigger bindings.
SET LOCAL lock_timeout = '5s';

-- Lock the source before its history. Concurrent business writes finish before the move.
DO $$
DECLARE source record;
BEGIN
  FOR source IN
    SELECT DISTINCT t.tgrelid::regclass AS relation
    FROM pg_catalog.pg_trigger t
    WHERE t.tgfoid IN ('audit.capture()'::regprocedure,'audit.stamp()'::regprocedure)
      AND NOT t.tgisinternal
      AND t.tgrelid IN (SELECT c.oid FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname <> 'audit')
    ORDER BY relation
  LOOP
    EXECUTE format('LOCK TABLE %s IN ACCESS EXCLUSIVE MODE',source.relation);
  END LOOP;
END $$;

DO $$
DECLARE history record;
BEGIN
  FOR history IN
    SELECT c.relname FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='audit' AND c.relkind='r' AND left(c.relname,2)='z_'
    ORDER BY c.relname
  LOOP
    EXECUTE format('ALTER TABLE audit.%I SET SCHEMA his',history.relname);
  END LOOP;
END $$;

ALTER FUNCTION audit.context() SET SCHEMA his;
ALTER FUNCTION his.context() RENAME TO audit_context;
ALTER FUNCTION audit.stamp() SET SCHEMA his;
ALTER FUNCTION his.stamp() RENAME TO audit_stamp;
ALTER FUNCTION audit.snapshot(text,jsonb) SET SCHEMA his;
ALTER FUNCTION his.snapshot(text,jsonb) RENAME TO audit_snapshot;
ALTER FUNCTION audit.capture() SET SCHEMA his;
ALTER FUNCTION his.capture() RENAME TO audit_capture;
ALTER FUNCTION audit.reject_rewrite() SET SCHEMA his;
ALTER FUNCTION his.reject_rewrite() RENAME TO audit_reject_rewrite;
ALTER FUNCTION audit.install_metadata(regclass) SET SCHEMA his;
ALTER FUNCTION his.install_metadata(regclass) RENAME TO audit_install_metadata;
ALTER FUNCTION audit.retention_days() SET SCHEMA his;
ALTER FUNCTION his.retention_days() RENAME TO audit_retention_days;

-- PL/pgSQL body references and dynamic SQL must follow the moved objects.
CREATE OR REPLACE FUNCTION his.audit_stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb := his.audit_context();
DECLARE at_time timestamptz := statement_timestamp();
DECLARE utc timestamp := at_time AT TIME ZONE 'UTC';
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.created_user := actor->>'name';
    NEW.created_user_id := actor->>'id';
    NEW.created_at := at_time;
    NEW.created_date := utc::date;
    NEW.created_time := utc::time;
    NEW.created_ip := (actor->>'ip')::inet;
    NEW.updated_by_name := NULL;
    NEW.updated_user_id := NULL;
    NEW.updated_at := NULL;
    NEW.updated_date := NULL;
    NEW.updated_time := NULL;
    NEW.updated_ip := NULL;
  ELSE
    NEW.created_user := OLD.created_user;
    NEW.created_user_id := OLD.created_user_id;
    NEW.created_at := OLD.created_at;
    NEW.created_date := OLD.created_date;
    NEW.created_time := OLD.created_time;
    NEW.created_ip := OLD.created_ip;
    NEW.updated_by_name := actor->>'name';
    NEW.updated_user_id := actor->>'id';
    NEW.updated_at := at_time;
    NEW.updated_date := utc::date;
    NEW.updated_time := utc::time;
    NEW.updated_ip := (actor->>'ip')::inet;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION his.audit_capture() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb := his.audit_context();
DECLARE prior jsonb;
DECLARE next_value jsonb;
DECLARE record_value jsonb;
DECLARE record_key jsonb;
DECLARE scope text;
BEGIN
  IF TG_OP<>'INSERT' THEN prior := his.audit_snapshot(TG_TABLE_NAME,to_jsonb(OLD)); END IF;
  IF TG_OP<>'DELETE' THEN next_value := his.audit_snapshot(TG_TABLE_NAME,to_jsonb(NEW)); END IF;
  record_value := coalesce(next_value,prior);
  SELECT jsonb_object_agg(k,record_value->k) INTO record_key FROM unnest(TG_ARGV) AS k;
  scope := coalesce(record_value->>'facility_id', CASE WHEN TG_TABLE_NAME='facilities' THEN record_value->>'id' END,actor->>'facility');
  IF scope IS NULL AND TG_TABLE_NAME='staff_sessions' THEN
    SELECT facility_id INTO scope FROM his.staff_identities WHERE id=(record_value->>'identity_id')::uuid;
  END IF;
  EXECUTE format('INSERT INTO his.%I (operation,source_table,record_id,prior,after,actor_id,actor_name,source_ip,provenance,facility_id,request_id,db_principal,transaction_id,occurred_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', 'z_'||TG_TABLE_NAME)
    USING TG_OP,TG_TABLE_SCHEMA||'.'||TG_TABLE_NAME,record_key,prior,next_value,actor->>'id',actor->>'name',
      (actor->>'ip')::inet,actor->>'provenance',scope,(actor->>'request')::uuid,session_user,pg_current_xact_id(),statement_timestamp();
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION his.audit_install_metadata(target regclass) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s
    ADD COLUMN IF NOT EXISTS created_at timestamptz,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz,
    ADD COLUMN created_user text, ADD COLUMN created_user_id text,
    ADD COLUMN created_date date, ADD COLUMN created_time time,
    ADD COLUMN created_ip inet, ADD COLUMN updated_by_name text, ADD COLUMN updated_user_id text,
    ADD COLUMN updated_date date, ADD COLUMN updated_time time, ADD COLUMN updated_ip inet',target);
  EXECUTE format('UPDATE %s SET created_date=(created_at AT TIME ZONE ''UTC'')::date,
      created_time=(created_at AT TIME ZONE ''UTC'')::time WHERE created_at IS NOT NULL',target);
  EXECUTE format('CREATE TRIGGER metadata_stamp BEFORE INSERT OR UPDATE ON %s
    FOR EACH ROW EXECUTE FUNCTION his.audit_stamp()', target);
END $$;

-- RESTRICT is intentional. An unexpected legacy dependency must stop the migration.
DROP SCHEMA audit RESTRICT;
