-- Local synthetic roster. This seed does not amend existing dated rows.
INSERT INTO his.role_permissions(role_id,permission)
VALUES ('registration','op.appointments.view'),('registration','op.appointments.book'),
       ('registration','op.appointments.cancel'),('registration','op.appointments.check-in'),
       ('registration','op.queue.manage')
ON CONFLICT DO NOTHING;

INSERT INTO his.consultant_days(facility_id,consultant_id,service_day,availability)
SELECT f.id,e.id,(now() AT TIME ZONE f.time_zone)::date + day_offset,
       CASE WHEN e.facility_id='MAIN' AND e.id='DR12' AND day_offset=2 THEN 'On leave'
            WHEN e.facility_id='MAIN' AND e.id='DR02' AND day_offset=3 THEN 'Closed'
            ELSE 'Open' END
FROM his.facilities f
JOIN his.employees e ON e.facility_id=f.id AND e.is_consultant AND e.active
CROSS JOIN generate_series(0,13) AS dates(day_offset)
ON CONFLICT DO NOTHING;

INSERT INTO his.schedule_slots(facility_id,consultant_id,service_day,slot_time)
SELECT d.facility_id,d.consultant_id,d.service_day, times.slot_time
FROM his.consultant_days d
JOIN his.facilities f ON f.id=d.facility_id
CROSS JOIN (VALUES (time '09:00'),(time '09:30'),(time '10:00'),(time '10:30')) times(slot_time)
WHERE d.service_day BETWEEN (now() AT TIME ZONE f.time_zone)::date AND (now() AT TIME ZONE f.time_zone)::date+13
ON CONFLICT DO NOTHING;
