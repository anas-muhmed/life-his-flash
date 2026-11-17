ALTER TABLE his.departments
  ADD COLUMN code text,
  ADD COLUMN type text CHECK (type IN ('Clinical','Diagnostic','Non-clinical')),
  ADD COLUMN hod text NOT NULL DEFAULT '' CHECK (length(hod)<=120),
  ADD COLUMN revision integer NOT NULL DEFAULT 0 CHECK (revision>=0),
  ALTER COLUMN token_prefix DROP NOT NULL;

-- Carry forward known prototype codes only where the legacy identity matches.
UPDATE his.departments SET code=CASE
  WHEN id='D01' AND name='General Medicine' THEN 'GMED'
  WHEN id='D02' AND name='Cardiology' THEN 'CARD'
  ELSE upper(id) END;
ALTER TABLE his.departments ALTER COLUMN code SET NOT NULL,
  ADD CONSTRAINT departments_code_format CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'),
  ADD CONSTRAINT departments_facility_code UNIQUE(facility_id,code);
CREATE UNIQUE INDEX departments_facility_name ON his.departments(facility_id,lower(btrim(name)));

CREATE FUNCTION his.guard_department_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF OLD.active AND NOT NEW.active AND EXISTS (
    SELECT 1 FROM his.employees e WHERE (e.facility_id,e.department_id)=(OLD.facility_id,OLD.id)
  ) THEN
    RAISE EXCEPTION 'Department has employee references' USING ERRCODE='23514', CONSTRAINT='department_has_staff';
  END IF;
  NEW.revision := OLD.revision+1;
  RETURN NEW;
END $$;
CREATE TRIGGER department_guard BEFORE UPDATE ON his.departments
  FOR EACH ROW EXECUTE FUNCTION his.guard_department_change();
REVOKE ALL ON FUNCTION his.guard_department_change() FROM PUBLIC;
GRANT INSERT (facility_id,id,code,name,type,hod,service_center_id,active) ON his.departments TO his_runtime;
GRANT UPDATE (code,name,type,hod,service_center_id,active) ON his.departments TO his_runtime;

INSERT INTO his.role_permissions(role_id,permission)
SELECT id,permission FROM his.roles CROSS JOIN (VALUES ('admin.departments.view'),('admin.departments.write')) p(permission)
WHERE id='it-admin' ON CONFLICT DO NOTHING;

-- Existing fixture and internal inserts can still supply just their legacy ID.
CREATE FUNCTION his.department_legacy_code() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.code IS NULL THEN
    NEW.code := CASE
      WHEN NEW.id='D01' AND NEW.name='General Medicine' THEN 'GMED'
      WHEN NEW.id='D02' AND NEW.name='Cardiology' THEN 'CARD'
      ELSE upper(NEW.id) END;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER department_legacy_code BEFORE INSERT ON his.departments
  FOR EACH ROW EXECUTE FUNCTION his.department_legacy_code();
REVOKE ALL ON FUNCTION his.department_legacy_code() FROM PUBLIC;
