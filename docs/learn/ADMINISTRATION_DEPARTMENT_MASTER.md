# Department Master: owner walkthrough

A **department** is an organisational unit, such as Cardiology. A **service center** is the location or operational unit where a service is delivered, such as Cardiac Sciences Block. A department code such as `CARD` is a label administrators recognise. The internal ID is what staff and encounters use to refer to the department; editing the label does not change that ID. Type classifies the department, and HOD is optional display text. Typing a name there does not grant permissions or assign an employee. Active decides whether the master can be used going forward.

*Manglish:* Department ennu parayunnathu hospitalile oru team aanu. Service Center aa team service nalkunna sthalam. HOD field-il peru type cheythal employee account link aavilla.

```mermaid
flowchart LR
  A["IT Admin: Add Imaging Annex"] --> B["Fastify: verify role and facility"]
  B --> C["PostgreSQL transaction"]
  SC["Active Radiology Wing in same facility"] --> C
  C --> D["his.departments: current row"]
  C --> H["audit.z_departments: before and after"]
  D --> E["Existing employee links use stable department ID"]
  C --> F["If audit fails: roll back both"]
```

There are four creation fields: `created_user`, `created_date`, `created_time`, and `created_ip`. The four update fields are `updated_by_name`, `updated_date`, `updated_time`, and `updated_ip`. They are filled on the first edit, not on creation. Stable actor IDs and timestamps are stored alongside them. The audit table keeps a separate event when location mapping, HOD, name, or status changes. Deactivation is an UPDATE with `active` changing from true to false. On localhost the HTTP peer can be `127.0.0.1`.

*Manglish:* Main table-il ippozhathe value aanu. Audit table-il pazhaya value-um puthiya value-um undu. Audit save fail aayal department update-um save aavilla.

1. Open [the Department demo](http://127.0.0.1:4176/#admin) and sign in as `it.admin@lifehis.test`. Retrieve the synthetic demo password as shown in the [engineering evidence](../evidence/department-master/README.md#demo).
2. Click **Department Master → Add department**. Use a fresh code such as `IMG-TRAIN`, name **Imaging Annex Training**, type **Diagnostic**, mapped center **Radiology Wing**, and a made-up HOD. Reload. Search by the HOD or the center name.
3. Edit the HOD or name. Search using the new value; the old search may correctly stop matching. Toggle the training record off and on. A second IT Admin browser profile can confirm the committed state. Try to deactivate seeded Cardiology to see the staff dependency guard.
4. On the **4176 profile's** PostgreSQL connection with an authorised reader, inspect the row and its audit events. Filters keep output focused on your synthetic record.

```sql
SELECT facility_id, id, code, name, hod, active,
       created_user, created_date, created_time, created_ip,
       updated_by_name, updated_date, updated_time, updated_ip
FROM his.departments WHERE facility_id = 'MAIN' AND code = 'IMG-TRAIN';

SELECT h.operation, h.occurred_at, h.actor_name, h.source_ip,
       h.prior->>'hod' AS old_hod, h.after->>'hod' AS new_hod,
       h.prior->>'active' AS was_active, h.after->>'active' AS is_active
FROM audit.z_departments h
JOIN his.departments d
  ON d.facility_id = h.facility_id AND d.id = h.record_id->>'id'
WHERE d.facility_id = 'MAIN' AND d.code = 'IMG-TRAIN'
ORDER BY h.event_id;
```

Check yourself: (1) What keeps older encounter links intact after a department name changes? (2) Why can you deactivate the training department but not Cardiology? (3) If the audit trigger fails, which change should a second browser see?
