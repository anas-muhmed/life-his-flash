-- Central installer for ordinary, application-owned, non-partitioned tables.
-- Call only from reviewed migrations or the synthetic developer CLI.
CREATE FUNCTION his.audit_metadata(target regclass, apply_change boolean) RETURNS text[]
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  expected record;
  actual oid;
  missing text[] := ARRAY[]::text[];
  extensions text[] := ARRAY[]::text[];
BEGIN
  FOR expected IN SELECT * FROM (VALUES
    ('created_user','text'), ('created_date','date'), ('created_time','time without time zone'),
    ('updated_by_name','text'), ('updated_date','date'), ('updated_time','time without time zone'),
    ('created_ip','inet'), ('updated_ip','inet'),
    ('created_user_id','text'), ('updated_user_id','text'),
    ('created_at','timestamp with time zone'), ('updated_at','timestamp with time zone')
  ) f(name,kind) LOOP
    SELECT atttypid INTO actual FROM pg_attribute
      WHERE attrelid=target AND attname=expected.name AND NOT attisdropped;
    IF actual IS NULL THEN
      missing := array_append(missing,expected.name);
      extensions := array_append(extensions,format('ADD COLUMN %I %s',expected.name,expected.kind));
    ELSIF actual <> to_regtype(expected.kind) THEN
      RAISE EXCEPTION 'Incompatible metadata field %.%', target, expected.name;
    END IF;
  END LOOP;
  IF apply_change AND cardinality(extensions)>0 THEN
    EXECUTE format('ALTER TABLE %s %s',target,array_to_string(extensions,', '));
  END IF;
  RETURN missing;
END $$;

CREATE FUNCTION his.audit_trigger_matches(target regclass, trigger_name text, handler regprocedure, shape integer, key_args bytea DEFAULT ''::bytea) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT coalesce((SELECT tgenabled='O' AND tgfoid=handler AND tgtype=shape
    AND tgargs=key_args AND tgqual IS NULL AND tgattr=''::int2vector
    FROM pg_trigger WHERE tgrelid=target AND tgname=trigger_name AND NOT tgisinternal),false)
$$;

CREATE FUNCTION his.audit_provision(target regclass, apply_change boolean DEFAULT false) RETURNS text[]
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  info record;
  history regclass;
  keys text[];
  args text;
  raw_args bytea;
  missing text[];
  history_missing text[];
  guard_ok boolean;
  stamp_ok boolean;
  history_stamp_ok boolean;
  capture_ok boolean;
  truncate_ok boolean;
  issues text[] := ARRAY[]::text[];
BEGIN
  SELECT c.relname,n.nspname,c.relkind,c.relispartition,c.relpersistence,c.relowner INTO STRICT info
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.oid=target;
  IF info.nspname<>'his' OR info.relkind<>'r' OR info.relispartition OR info.relpersistence<>'p'
    OR info.relname !~ '^[a-z][a-z0-9_]{0,60}$' OR left(info.relname,2)='z_'
    OR info.relname IN ('audit_events','appointment_events','op_queue_events') THEN
    RAISE EXCEPTION 'Unsupported audit target %',target;
  END IF;
  IF NOT pg_has_role(current_user,info.relowner,'MEMBER') OR pg_has_role('his_runtime',info.relowner,'MEMBER') THEN
    RAISE EXCEPTION 'Table % needs an independent migration owner',target;
  END IF;
  IF apply_change THEN EXECUTE format('LOCK TABLE %s IN ACCESS EXCLUSIVE MODE',target); END IF;
  SELECT array_agg(a.attname ORDER BY k.pos) INTO keys
    FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(n,pos)
    JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.n
    WHERE i.indrelid=target AND i.indisprimary AND k.pos<=i.indnkeyatts;
  IF keys IS NULL THEN RAISE EXCEPTION 'Table % requires a primary key',target; END IF;
  IF info.relname IN ('staff_sessions','registration_commands') THEN keys := ARRAY['audit_id']; END IF;
  SELECT string_agg(quote_literal(k),',' ORDER BY pos),
    string_agg(convert_to(k,'UTF8') || decode('00','hex'), ''::bytea ORDER BY pos)
    INTO args,raw_args FROM unnest(keys) WITH ORDINALITY q(k,pos);

  history := to_regclass(format('his.%I','z_'||info.relname));
  missing := his.audit_metadata(target,false);
  stamp_ok := his.audit_trigger_matches(target,'metadata_stamp','his.audit_stamp()',23);
  capture_ok := his.audit_trigger_matches(target,'history_capture','his.audit_capture()',29,raw_args);
  truncate_ok := his.audit_trigger_matches(target,'deny_unaudited_truncate','his.audit_reject_rewrite()',34);
  IF NOT stamp_ok THEN issues := array_append(issues,'metadata_stamp'); END IF;
  IF NOT capture_ok THEN issues := array_append(issues,'history_capture'); END IF;
  IF NOT truncate_ok THEN issues := array_append(issues,'deny_unaudited_truncate'); END IF;
  IF EXISTS(SELECT FROM pg_trigger WHERE tgrelid=target AND
    (tgname=ANY(issues) OR (tgfoid='his.audit_capture()'::regprocedure AND tgname<>'history_capture'))) THEN
    RAISE EXCEPTION 'Incompatible trigger on %; review manually',target;
  END IF;
  IF has_table_privilege('his_runtime',target,'TRUNCATE,TRIGGER') THEN
    RAISE EXCEPTION 'Unexpected TRUNCATE or TRIGGER privilege on %',target;
  END IF;
  IF history IS NULL THEN
    issues := array_append(issues,'history table');
    history_missing := ARRAY[]::text[];
    guard_ok := false;
    history_stamp_ok := false;
  ELSE
    IF NOT EXISTS(SELECT FROM pg_class WHERE oid=history AND relkind='r' AND relpersistence='p'
        AND NOT pg_has_role('his_runtime',relowner,'MEMBER'))
      OR NOT EXISTS(SELECT FROM pg_attribute a JOIN pg_index i ON i.indrelid=a.attrelid
        WHERE a.attrelid=history AND i.indisprimary AND i.indnkeyatts=1 AND i.indkey[0]=a.attnum
          AND a.attname='event_id' AND a.attidentity='a')
      OR has_table_privilege('his_runtime',history,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
      OR has_any_column_privilege('his_runtime',history,'INSERT,UPDATE')
      OR EXISTS(
        SELECT FROM (VALUES ('event_id','bigint'),('operation','text'),('source_table','text'),
          ('record_id','jsonb'),('prior','jsonb'),('after','jsonb'),('actor_id','text'),
          ('actor_name','text'),('source_ip','inet'),('provenance','text'),('facility_id','text'),
          ('request_id','uuid'),('db_principal','text'),('transaction_id','xid8'),('occurred_at','timestamp with time zone')) e(name,kind)
        WHERE NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid=history AND a.attname=e.name
          AND a.atttypid=to_regtype(e.kind) AND NOT a.attisdropped)
      ) THEN
      RAISE EXCEPTION 'Incompatible or writable audit history %; review manually',history;
    END IF;
    history_missing := his.audit_metadata(history,false);
    guard_ok := his.audit_trigger_matches(history,'deny_history_rewrite','his.audit_reject_rewrite()',58);
    history_stamp_ok := his.audit_trigger_matches(history,'metadata_stamp','his.audit_stamp()',23);
    IF EXISTS(SELECT FROM pg_trigger WHERE tgrelid=history AND
      ((tgname='deny_history_rewrite' AND NOT guard_ok) OR (tgname='metadata_stamp' AND NOT history_stamp_ok)
        OR tgfoid='his.audit_capture()'::regprocedure)) THEN
      RAISE EXCEPTION 'Incompatible history trigger on %; review manually',history;
    END IF;
    IF NOT guard_ok THEN issues := array_append(issues,'deny_history_rewrite'); END IF;
    IF NOT history_stamp_ok THEN issues := array_append(issues,'history metadata_stamp'); END IF;
  END IF;
  issues := issues || missing || history_missing;
  IF NOT apply_change OR cardinality(issues)=0 THEN RETURN issues; END IF;

  PERFORM his.audit_metadata(target,true);
  IF history IS NULL THEN
    EXECUTE format('CREATE TABLE his.%I (
      event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, operation text NOT NULL,
      source_table text NOT NULL, record_id jsonb NOT NULL, prior jsonb, after jsonb,
      actor_id text, actor_name text NOT NULL, source_ip inet, provenance text NOT NULL,
      facility_id text, request_id uuid, db_principal text NOT NULL, transaction_id xid8 NOT NULL,
      occurred_at timestamptz NOT NULL)', 'z_'||info.relname);
    history := to_regclass(format('his.%I','z_'||info.relname));
    EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, his_runtime',history);
  END IF;
  PERFORM his.audit_metadata(history,true);
  IF NOT history_stamp_ok THEN EXECUTE format('CREATE TRIGGER metadata_stamp BEFORE INSERT OR UPDATE ON %s
    FOR EACH ROW EXECUTE FUNCTION his.audit_stamp()',history); END IF;
  IF NOT guard_ok THEN EXECUTE format('CREATE TRIGGER deny_history_rewrite BEFORE UPDATE OR DELETE OR TRUNCATE ON %s
    FOR EACH STATEMENT EXECUTE FUNCTION his.audit_reject_rewrite()',history); END IF;
  IF NOT stamp_ok THEN EXECUTE format('CREATE TRIGGER metadata_stamp BEFORE INSERT OR UPDATE ON %s
    FOR EACH ROW EXECUTE FUNCTION his.audit_stamp()',target); END IF;
  IF NOT capture_ok THEN EXECUTE format('CREATE TRIGGER history_capture AFTER INSERT OR UPDATE OR DELETE ON %s
    FOR EACH ROW EXECUTE FUNCTION his.audit_capture(%s)',target,args); END IF;
  IF NOT truncate_ok THEN EXECUTE format('CREATE TRIGGER deny_unaudited_truncate BEFORE TRUNCATE ON %s
    FOR EACH STATEMENT EXECUTE FUNCTION his.audit_reject_rewrite()',target); END IF;
  RETURN issues;
END $$;

REVOKE ALL ON FUNCTION his.audit_metadata(regclass,boolean),
  his.audit_trigger_matches(regclass,text,regprocedure,integer,bytea),
  his.audit_provision(regclass,boolean) FROM PUBLIC;
