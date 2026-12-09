import assert from 'node:assert/strict';
import { migrate } from '../prepare-db.mjs';
import { ident } from '../saas-pilot/provision.mjs';

// Invoked only by the loopback finance review for its two fixed pilot fixtures.
export async function upgradeServiceReview(lab,customer) {
  const existing=await lab.admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[customer.database]);
  if(!existing.rowCount) return;
  const db=await lab.connect(customer.database);
  try {
    await verifyFixture(db,customer);
    await db.query('SET ROLE '+ident(customer.database+'_owner'));
    await migrate(db);
  } finally {await db.end();}
}

async function verifyFixture(db,customer) {
  assert.ok(['pilot_hospital_a','pilot_hospital_b'].includes(customer.database));
  const {rows:[marker]}=await db.query('SELECT customer_id,ready FROM public.lifehis_customer_identity WHERE singleton');
  assert.deepEqual(marker,{customer_id:customer.id,ready:true});
}

export async function seedServiceReview(lab,customer) {
  assert.equal(customer.database,'pilot_hospital_a');
  const db=await lab.connect(customer.database);
  try {
    await verifyFixture(db,customer);
    await db.query('SET ROLE '+ident(customer.database+'_owner'));
    await db.query('BEGIN');
    await db.query(`INSERT INTO his.service_facility_grants (identity_id,facility_id,can_edit)
      SELECT i.id,f.id,true FROM his.staff_identities i CROSS JOIN his.facilities f
      WHERE i.login='it.admin@a.pilot.test' AND f.id IN ('MAIN','BRANCH')
      ON CONFLICT DO NOTHING;
      INSERT INTO his.role_permissions(role_id,permission) VALUES('it-admin','admin.services.shared-write') ON CONFLICT DO NOTHING`);
    const {rows:[identity]}=await db.query(`INSERT INTO his.service_identities(id,name,classification)
      VALUES('a3000000-0000-4000-8000-000000000001','Review fixture · Ultrasound','radiology')
      ON CONFLICT(id) DO NOTHING RETURNING id`);
    if(identity) {
      await db.query(`INSERT INTO his.services(facility_id,id,code,name,classification,standard_minor,active,
          department_id,service_center_id,gst_percent,logical_service_id)
        SELECT f.id,'SVC003-REVIEW','SVC003-REVIEW','Review fixture · Ultrasound','radiology',
          CASE f.id WHEN 'MAIN' THEN 65000 ELSE 48000 END,true,d.id,c.id,0,$1
        FROM his.facilities f
        JOIN LATERAL (SELECT id,service_center_id FROM his.departments WHERE facility_id=f.id AND active
          ORDER BY (service_center_id IS NOT NULL) DESC,id LIMIT 1) d ON true
        JOIN LATERAL (SELECT id FROM his.service_centers WHERE facility_id=f.id AND active
          ORDER BY (id=d.service_center_id) DESC NULLS LAST,id LIMIT 1) c ON true
        WHERE f.id IN ('MAIN','BRANCH')`,[identity.id]);
      await db.query(`INSERT INTO his.facility_tariff_groups(facility_id,tariff_group_id,active)
        SELECT facility_id,id,true FROM his.tariff_groups WHERE (facility_id='MAIN' AND code IN ('GENERAL','DELUXE'))
          OR (facility_id='BRANCH' AND code IN ('GENERAL','AC'))
        ON CONFLICT(facility_id,tariff_group_id) DO UPDATE SET active=true`);
      await db.query(`INSERT INTO his.service_tariff_revisions(facility_id,service_id,tariff_group_id,effective_from,amount_minor,active)
        SELECT f.id,'SVC003-REVIEW',g.id,(statement_timestamp() AT TIME ZONE f.time_zone)::date+v.offset_days,
          v.amount_minor,true
        FROM (VALUES ('MAIN','GENERAL',0,0),('MAIN','GENERAL',10,62000),('BRANCH','GENERAL',0,47500),
          ('BRANCH','AC',-1,68000),('BRANCH','AC',14,71000),
          ('MAIN','GENERAL',-30,58000),('MAIN','GENERAL',-60,57000),('MAIN','GENERAL',-90,56000),
          ('MAIN','GENERAL',-120,55000),('MAIN','GENERAL',-150,54000),('MAIN','GENERAL',-180,53000)
        ) v(facility,code,offset_days,amount_minor)
        JOIN his.facilities f ON f.id=v.facility JOIN his.tariff_groups g ON (g.facility_id,g.code)=(f.id,v.code)`);
    }
    // These explicit links are fixture-only. Production migrations create no
    // inferred equivalences, branch mappings or price records.
    const inserted=await db.query(`INSERT INTO his.tariff_group_comparisons(id,name)
      VALUES ('a3100000-0000-4000-8000-000000000001','General'),
        ('a3100000-0000-4000-8000-000000000002','Deluxe'),
        ('a3100000-0000-4000-8000-000000000003','AC')
      ON CONFLICT(id) DO NOTHING RETURNING id`);
    if(inserted.rowCount) {
      await db.query(`UPDATE his.tariff_groups g SET comparison_id=v.comparison_id::uuid,revision=revision+1
        FROM (VALUES ('MAIN','GENERAL','a3100000-0000-4000-8000-000000000001'),
          ('BRANCH','GENERAL','a3100000-0000-4000-8000-000000000001'),
          ('MAIN','DELUXE','a3100000-0000-4000-8000-000000000002'),
          ('BRANCH','DELUXE','a3100000-0000-4000-8000-000000000002'),
          ('MAIN','AC','a3100000-0000-4000-8000-000000000003'),
          ('BRANCH','AC','a3100000-0000-4000-8000-000000000003')) v(facility,code,comparison_id)
        WHERE (g.facility_id,g.code)=(v.facility,v.code) AND g.comparison_id IS NULL`);
      await db.query(`INSERT INTO his.service_tariff_revisions(facility_id,service_id,tariff_group_id,effective_from,amount_minor,active)
        SELECT g.facility_id,s.id,g.id,(statement_timestamp() AT TIME ZONE f.time_zone)::date+CASE WHEN EXISTS(
          SELECT 1 FROM his.service_tariff_revisions r
          WHERE (r.facility_id,r.service_id,r.tariff_group_id)=(g.facility_id,s.id,g.id)
            AND r.effective_from=(statement_timestamp() AT TIME ZONE f.time_zone)::date) THEN 1 ELSE 0 END,NULL,false
        FROM his.tariff_groups g JOIN his.facilities f ON f.id=g.facility_id
        JOIN his.services s ON s.facility_id=g.facility_id AND s.id='SVC003-REVIEW'
        WHERE g.facility_id='BRANCH' AND g.code='AC'
        ON CONFLICT (facility_id,service_id,tariff_group_id,effective_from) DO NOTHING`);
      await db.query(`INSERT INTO his.services(facility_id,id,code,name,classification,active,standard_minor,
          department_id,service_center_id,gst_percent)
        SELECT facility_id,'SVC003-LOCAL','SVC003-LOCAL','Review fixture · Main-only service',classification,true,
          standard_minor,department_id,service_center_id,gst_percent
        FROM his.services WHERE facility_id='MAIN' AND id='SVC003-REVIEW' ON CONFLICT DO NOTHING`);
    }
    await db.query(`INSERT INTO his.service_tariff_revisions(facility_id,service_id,tariff_group_id,effective_from,amount_minor,active)
      SELECT f.id,s.id,g.id,(statement_timestamp() AT TIME ZONE f.time_zone)::date,NULL,false
      FROM his.services s JOIN his.facilities f ON f.id=s.facility_id
      JOIN his.tariff_groups g ON g.facility_id=f.id AND g.code='GENERAL'
      JOIN his.facility_tariff_groups m ON (m.facility_id,m.tariff_group_id)=(f.id,g.id)
      WHERE f.id='MAIN' AND s.id='SVC003-LOCAL' AND NOT EXISTS (
        SELECT 1 FROM his.service_tariff_revisions r WHERE (r.facility_id,r.service_id,r.tariff_group_id)=(f.id,s.id,g.id))`);
    await db.query('COMMIT');
  } catch(error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {await db.end();}
}
