-- The migration owner records reviewed exceptions here. This is migration metadata,
-- like public.his_migrations, and is not a hospital business table.
CREATE TABLE public.his_audit_exemptions (
  table_name text PRIMARY KEY CHECK (table_name ~ '^his\.[a-z][a-z0-9_]{0,60}$'),
  migration_filename text NOT NULL,
  approval_reference text NOT NULL CHECK (btrim(approval_reference) <> ''),
  reason text NOT NULL CHECK (btrim(reason) <> '')
);
REVOKE ALL ON public.his_audit_exemptions FROM PUBLIC, his_runtime;

CREATE FUNCTION his.audit_exempt_provision(target regclass, apply_change boolean DEFAULT false) RETURNS text[]
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  info record;
  missing text[];
  has_stamp boolean;
BEGIN
  SELECT c.relname,n.nspname,c.relkind,c.relispartition,c.relpersistence,c.relowner INTO STRICT info
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.oid=target;
  IF info.nspname<>'his' OR info.relkind<>'r' OR info.relispartition OR info.relpersistence<>'p'
     OR info.relname !~ '^[a-z][a-z0-9_]{0,60}$' OR left(info.relname,2)='z_'
     OR NOT pg_has_role(current_user,info.relowner,'MEMBER')
     OR pg_has_role('his_runtime',info.relowner,'MEMBER')
     OR has_table_privilege('his_runtime',target,'TRIGGER') THEN
    RAISE EXCEPTION 'Unsupported audit exemption target %',target;
  END IF;

  IF apply_change THEN EXECUTE format('LOCK TABLE %s IN ACCESS EXCLUSIVE MODE',target); END IF;
  IF to_regclass(format('his.%I','z_'||info.relname)) IS NOT NULL
     OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid=target AND tgfoid='his.audit_capture()'::regprocedure) THEN
    RAISE EXCEPTION 'Audit history already exists for %; preserve it and review manually',target;
  END IF;

  missing := his.audit_metadata(target,false);
  has_stamp := his.audit_trigger_matches(target,'metadata_stamp','his.audit_stamp()',23);
  IF NOT has_stamp THEN
    IF EXISTS(SELECT FROM pg_trigger WHERE tgrelid=target AND tgname='metadata_stamp') THEN
      RAISE EXCEPTION 'Incompatible metadata trigger on %',target;
    END IF;
    missing := array_append(missing,'metadata_stamp');
  END IF;
  IF apply_change AND cardinality(missing)>0 THEN
    PERFORM his.audit_metadata(target,true);
    IF NOT has_stamp THEN
      EXECUTE format('CREATE TRIGGER metadata_stamp BEFORE INSERT OR UPDATE ON %s
        FOR EACH ROW EXECUTE FUNCTION his.audit_stamp()',target);
    END IF;
  END IF;
  RETURN missing;
END $$;

REVOKE ALL ON FUNCTION his.audit_exempt_provision(regclass,boolean) FROM PUBLIC,his_runtime;
