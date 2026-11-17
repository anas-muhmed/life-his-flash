CREATE SCHEMA audit;
REVOKE ALL ON SCHEMA audit FROM PUBLIC;

CREATE TABLE his.service_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id text NOT NULL REFERENCES his.facilities(id),
  code text NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'),
  name text NOT NULL CHECK (name=btrim(name) AND length(name) BETWEEN 1 AND 120),
  type text NOT NULL CHECK (type IN ('Billing counter','Diagnostic','Clinical','Pharmacy')),
  location text NOT NULL DEFAULT '' CHECK (length(location)<=160),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 0 CHECK (revision>=0),
  UNIQUE (facility_id,id),
  CONSTRAINT service_centers_facility_code UNIQUE (facility_id,code)
);
CREATE UNIQUE INDEX service_centers_facility_name ON his.service_centers(facility_id,lower(name));

ALTER TABLE his.departments ADD COLUMN service_center_id uuid,
  ADD FOREIGN KEY (facility_id,service_center_id) REFERENCES his.service_centers(facility_id,id);
ALTER TABLE his.services ADD COLUMN service_center_id uuid,
  ADD FOREIGN KEY (facility_id,service_center_id) REFERENCES his.service_centers(facility_id,id);
CREATE INDEX departments_center ON his.departments(facility_id,service_center_id);
CREATE INDEX services_center ON his.services(facility_id,service_center_id);
GRANT SELECT,INSERT ON his.service_centers TO his_runtime;
GRANT UPDATE (code,name,type,location,active,revision) ON his.service_centers TO his_runtime;

CREATE FUNCTION his.check_active_center() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE enabled boolean;
BEGIN
  IF NEW.active AND NEW.service_center_id IS NOT NULL THEN
    IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
      RAISE EXCEPTION 'Center dependency writes require READ COMMITTED' USING ERRCODE='0A000';
    END IF;
    SELECT active INTO enabled FROM his.service_centers
    WHERE facility_id=NEW.facility_id AND id=NEW.service_center_id FOR SHARE;
    IF enabled IS NOT TRUE THEN
      RAISE EXCEPTION 'An active record requires an active service center'
        USING ERRCODE='23514', CONSTRAINT='service_center_active_dependency';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION his.guard_center_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF OLD.active AND NOT NEW.active AND current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION 'Center dependency writes require READ COMMITTED' USING ERRCODE='0A000';
  END IF;
  IF OLD.active AND NOT NEW.active AND (
    EXISTS(SELECT 1 FROM his.departments WHERE facility_id=OLD.facility_id AND service_center_id=OLD.id AND active)
    OR EXISTS(SELECT 1 FROM his.services WHERE facility_id=OLD.facility_id AND service_center_id=OLD.id AND active)
  ) THEN
    RAISE EXCEPTION 'Active departments or services use this service center'
      USING ERRCODE='23514', CONSTRAINT='service_center_active_dependency';
  END IF;
  NEW.revision := OLD.revision+1;
  RETURN NEW;
END $$;
CREATE TRIGGER center_parent BEFORE UPDATE ON his.service_centers FOR EACH ROW EXECUTE FUNCTION his.guard_center_change();
CREATE TRIGGER center_child BEFORE INSERT OR UPDATE OF facility_id,service_center_id,active ON his.departments
  FOR EACH ROW EXECUTE FUNCTION his.check_active_center();
CREATE TRIGGER center_child BEFORE INSERT OR UPDATE OF facility_id,service_center_id,active ON his.services
  FOR EACH ROW EXECUTE FUNCTION his.check_active_center();

-- A non-secret record key for session history.
ALTER TABLE his.staff_sessions ADD COLUMN audit_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE his.registration_commands ADD COLUMN audit_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;

CREATE FUNCTION audit.context() RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE supplied jsonb;
BEGIN
  IF pg_has_role(session_user,'his_runtime','MEMBER') AND NOT
     (SELECT rolsuper FROM pg_roles WHERE rolname=session_user) THEN
    supplied := nullif(current_setting('his.verified_actor',true),'')::jsonb;
    IF supplied->>'id' IS NOT NULL THEN
      RETURN supplied || jsonb_build_object('principal',session_user,'provenance','authenticated-http-peer');
    END IF;
  END IF;
  RETURN jsonb_build_object('name',session_user,'id',NULL,'ip',inet_client_addr(),
    'principal',session_user,'provenance',CASE WHEN inet_client_addr() IS NULL THEN 'database-local' ELSE 'database-peer' END);
END $$;

CREATE FUNCTION audit.stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb := audit.context();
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

CREATE FUNCTION audit.snapshot(source text, row_value jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT CASE WHEN source='patients' THEN
    jsonb_build_object('id',row_value->'id','facility_id',row_value->'facility_id','uhid',row_value->'uhid')
  ELSE row_value - ARRAY['password_hash','token_hash','body_hash','booking_key','command_key'] END
$$;

CREATE FUNCTION audit.capture() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb := audit.context();
DECLARE prior jsonb;
DECLARE next_value jsonb;
DECLARE record_value jsonb;
DECLARE record_key jsonb;
DECLARE scope text;
BEGIN
  IF TG_OP<>'INSERT' THEN prior := audit.snapshot(TG_TABLE_NAME,to_jsonb(OLD)); END IF;
  IF TG_OP<>'DELETE' THEN next_value := audit.snapshot(TG_TABLE_NAME,to_jsonb(NEW)); END IF;
  record_value := coalesce(next_value,prior);
  SELECT jsonb_object_agg(k,record_value->k) INTO record_key FROM unnest(TG_ARGV) AS k;
  scope := coalesce(record_value->>'facility_id', CASE WHEN TG_TABLE_NAME='facilities' THEN record_value->>'id' END,actor->>'facility');
  IF scope IS NULL AND TG_TABLE_NAME='staff_sessions' THEN
    SELECT facility_id INTO scope FROM his.staff_identities WHERE id=(record_value->>'identity_id')::uuid;
  END IF;
  EXECUTE format('INSERT INTO audit.%I (operation,source_table,record_id,prior,after,actor_id,actor_name,source_ip,provenance,facility_id,request_id,db_principal,transaction_id,occurred_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', 'z_'||TG_TABLE_NAME)
    USING TG_OP,TG_TABLE_SCHEMA||'.'||TG_TABLE_NAME,record_key,prior,next_value,actor->>'id',actor->>'name',
      (actor->>'ip')::inet,actor->>'provenance',scope,(actor->>'request')::uuid,session_user,pg_current_xact_id(),statement_timestamp();
  RETURN NULL;
END $$;

CREATE FUNCTION audit.reject_rewrite() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Audit history is append-only' USING ERRCODE='42501';
END $$;

CREATE FUNCTION audit.install_metadata(target regclass) RETURNS void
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
    FOR EACH ROW EXECUTE FUNCTION audit.stamp()', target);
END $$;

DO $$
DECLARE target record;
DECLARE history regclass;
DECLARE key_arguments text;
BEGIN
  FOR target IN SELECT c.oid::regclass AS relation,c.relname FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='his' AND c.relkind='r'
  LOOP
    PERFORM audit.install_metadata(target.relation);
    IF target.relname IN ('audit_events','appointment_events','op_queue_events') THEN
      EXECUTE format('CREATE TRIGGER deny_history_rewrite BEFORE UPDATE OR DELETE OR TRUNCATE ON %s
        FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_rewrite()',target.relation);
      CONTINUE;
    END IF;
    SELECT string_agg(quote_literal(a.attname),',' ORDER BY k.ordinality) INTO key_arguments
    FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(attnum,ordinality)
    JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.attnum WHERE i.indrelid=target.relation AND i.indisprimary;
    IF target.relname IN ('staff_sessions','registration_commands') THEN key_arguments := quote_literal('audit_id'); END IF;
    EXECUTE format('CREATE TABLE audit.%I (
      event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, operation text NOT NULL,
      source_table text NOT NULL, record_id jsonb NOT NULL, prior jsonb, after jsonb,
      actor_id text, actor_name text NOT NULL, source_ip inet, provenance text NOT NULL,
      facility_id text, request_id uuid, db_principal text NOT NULL, transaction_id xid8 NOT NULL,
      occurred_at timestamptz NOT NULL)', 'z_'||target.relname);
    history := format('audit.%I','z_'||target.relname)::regclass;
    PERFORM audit.install_metadata(history);
    EXECUTE format('CREATE TRIGGER deny_history_rewrite BEFORE UPDATE OR DELETE OR TRUNCATE ON %s
      FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_rewrite()',history);
    EXECUTE format('CREATE TRIGGER history_capture AFTER INSERT OR UPDATE OR DELETE ON %s
      FOR EACH ROW EXECUTE FUNCTION audit.capture(%s)',target.relation,key_arguments);
    EXECUTE format('CREATE TRIGGER deny_unaudited_truncate BEFORE TRUNCATE ON %s
      FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_rewrite()',target.relation);
  END LOOP;
  PERFORM audit.install_metadata('public.his_migrations');
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA audit FROM PUBLIC;
REVOKE ALL ON FUNCTION his.check_active_center(), his.guard_center_change() FROM PUBLIC;
GRANT USAGE ON SCHEMA audit TO his_runtime;
GRANT EXECUTE ON FUNCTION audit.context() TO his_runtime;
CREATE INDEX z_service_centers_scope_history ON audit.z_service_centers(facility_id,event_id DESC);

-- Operational policy input only. Nothing purges history on a timer.
CREATE FUNCTION audit.retention_days() RETURNS integer
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT coalesce(nullif(current_setting('his.audit_retention_days',true), '')::int,365)
$$;
REVOKE ALL ON FUNCTION audit.retention_days() FROM PUBLIC;
