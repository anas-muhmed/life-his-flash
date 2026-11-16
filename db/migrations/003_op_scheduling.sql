CREATE TABLE his.consultant_days (
    facility_id text NOT NULL,
    consultant_id text NOT NULL,
    service_day date NOT NULL,
    availability text NOT NULL CHECK (availability IN ('Open','On leave','Closed')),
    PRIMARY KEY (facility_id, consultant_id, service_day),
    FOREIGN KEY (facility_id, consultant_id) REFERENCES his.employees(facility_id, id)
);

CREATE TABLE his.schedule_slots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id text NOT NULL,
    consultant_id text NOT NULL,
    service_day date NOT NULL,
    slot_time time(0) NOT NULL CHECK (
        extract(minute FROM slot_time) IN (0,30) AND extract(second FROM slot_time)=0
        AND slot_time < time '24:00'
    ),
    FOREIGN KEY (facility_id, consultant_id, service_day)
        REFERENCES his.consultant_days,
    UNIQUE (facility_id, consultant_id, service_day, slot_time),
    UNIQUE (facility_id, id, consultant_id, service_day)
);

CREATE TABLE his.appointments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id text NOT NULL,
    patient_id uuid NOT NULL,
    consultant_id text NOT NULL,
    service_day date NOT NULL,
    slot_id uuid NOT NULL,
    booking_key uuid NOT NULL,
    booked_by text NOT NULL,
    status text NOT NULL DEFAULT 'Booked' CHECK (status IN ('Booked','Cancelled','Checked-in')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (facility_id, slot_id, consultant_id, service_day)
        REFERENCES his.schedule_slots(facility_id, id, consultant_id, service_day),
    FOREIGN KEY (facility_id, patient_id) REFERENCES his.patients(facility_id,id),
    FOREIGN KEY (facility_id, booked_by) REFERENCES his.employees(facility_id,id),
    UNIQUE (facility_id,id),
    UNIQUE (facility_id,booked_by,booking_key),
    UNIQUE (facility_id,id,patient_id,consultant_id,service_day)
);
CREATE UNIQUE INDEX appointments_active_slot
    ON his.appointments(facility_id,slot_id) WHERE status <> 'Cancelled';
CREATE UNIQUE INDEX appointments_active_consultant_patient_day
    ON his.appointments(facility_id,consultant_id,service_day,patient_id) WHERE status <> 'Cancelled';
CREATE INDEX appointments_facility_day ON his.appointments(facility_id,service_day);

ALTER TABLE his.encounters ADD COLUMN appointment_id uuid UNIQUE;
ALTER TABLE his.encounters ADD CONSTRAINT encounter_appointment_context
    FOREIGN KEY (facility_id,appointment_id,patient_id,consultant_id,service_day)
    REFERENCES his.appointments(facility_id,id,patient_id,consultant_id,service_day);

CREATE TABLE his.appointment_events (
    facility_id text NOT NULL,
    appointment_id uuid NOT NULL,
    action text NOT NULL CHECK (action IN ('Booked','Cancelled','Checked-in')),
    actor_id text NOT NULL,
    correlation_id uuid NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (appointment_id,action),
    FOREIGN KEY (facility_id,appointment_id) REFERENCES his.appointments(facility_id,id),
    FOREIGN KEY (facility_id,actor_id) REFERENCES his.employees(facility_id,id)
);

CREATE SEQUENCE his.op_queue_order AS bigint;
ALTER TABLE his.op_tokens DROP CONSTRAINT op_tokens_status_check;
ALTER TABLE his.op_tokens ADD CONSTRAINT op_tokens_status_check
    CHECK (status IN ('Waiting','Called','Done'));
ALTER TABLE his.op_tokens ADD COLUMN revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0);
ALTER TABLE his.op_tokens ADD COLUMN queue_position bigint;
-- Preserve issuance order for previously registered patients.
WITH existing AS MATERIALIZED (
    SELECT id, row_number() OVER (ORDER BY issued_at, id) AS position FROM his.op_tokens
)
UPDATE his.op_tokens t SET queue_position=existing.position FROM existing WHERE t.id=existing.id;
SELECT setval('his.op_queue_order',greatest(coalesce(max(queue_position),0)+1,1),false) FROM his.op_tokens;
ALTER TABLE his.op_tokens ALTER COLUMN queue_position SET NOT NULL;
ALTER TABLE his.op_tokens ALTER COLUMN queue_position SET DEFAULT nextval('his.op_queue_order');
CREATE INDEX op_tokens_day_order ON his.op_tokens (facility_id, service_day, queue_position);

CREATE TABLE his.op_queue_events (
    facility_id text NOT NULL,
    token_id uuid NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    action text NOT NULL CHECK (action IN ('Call','Skip','Done')),
    actor_id text NOT NULL,
    correlation_id uuid NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (token_id,revision),
    FOREIGN KEY (facility_id,token_id) REFERENCES his.op_tokens(facility_id,id),
    FOREIGN KEY (facility_id,actor_id) REFERENCES his.employees(facility_id,id)
);

CREATE FUNCTION his.scheduling_slot(site text, slot uuid)
RETURNS TABLE(consultant_id text, department_id text, service_day text, today text, last_day text, token_prefix text, is_open boolean)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, his
AS $$
    SELECT s.consultant_id, e.department_id, s.service_day::text,
           (transaction_timestamp() AT TIME ZONE f.time_zone)::date::text,
           ((transaction_timestamp() AT TIME ZONE f.time_zone)::date+13)::text,
           d.token_prefix, (cd.availability='Open' AND e.active AND e.is_consultant AND d.active)
    FROM his.schedule_slots s
    JOIN his.consultant_days cd USING (facility_id,consultant_id,service_day)
    JOIN his.facilities f ON f.id=s.facility_id
    JOIN his.employees e ON (e.facility_id,e.id)=(s.facility_id,s.consultant_id)
    JOIN his.departments d ON (d.facility_id,d.id)=(e.facility_id,e.department_id)
    WHERE s.facility_id=site AND s.id=slot
    FOR SHARE OF s,cd,f,e,d
$$;
REVOKE ALL ON FUNCTION his.scheduling_slot(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION his.scheduling_slot(text,uuid) TO his_runtime;
GRANT SELECT ON his.consultant_days,his.schedule_slots,his.appointments,his.appointment_events,his.op_queue_events TO his_runtime;
GRANT INSERT ON his.appointments,his.appointment_events,his.op_queue_events TO his_runtime;
GRANT UPDATE (status) ON his.appointments TO his_runtime;
GRANT UPDATE (status,revision,queue_position) ON his.op_tokens TO his_runtime;
GRANT USAGE ON SEQUENCE his.op_queue_order TO his_runtime;
