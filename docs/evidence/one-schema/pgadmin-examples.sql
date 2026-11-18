-- Connect to the 4176 demo's read-only PostgreSQL profile.
SELECT current_database(), current_user, inet_server_port(),
       to_regclass('his.z_departments') AS department_history,
       to_regclass('his.z_service_centers') AS service_center_history;

SELECT code, name, location, active FROM his.service_centers
WHERE facility_id='MAIN' ORDER BY code;

SELECT code, name, type, hod, active FROM his.departments
WHERE facility_id='MAIN' ORDER BY code;

SELECT event_id, operation, actor_name, occurred_at,
       prior->>'name' AS previous_name, after->>'name' AS new_name
FROM his.z_departments
WHERE facility_id='MAIN'
  AND (prior->>'code'='TEST-DEPARTMENT' OR after->>'code'='TEST-DEPARTMENT')
ORDER BY event_id;

SELECT event_id, operation, actor_name, occurred_at,
       prior->>'location' AS previous_location, after->>'location' AS new_location
FROM his.z_service_centers
WHERE facility_id='MAIN'
ORDER BY event_id DESC LIMIT 20;
