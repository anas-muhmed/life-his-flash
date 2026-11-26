import type { Queryable } from '../db.js';
import type { PatientSummary } from '../domain.js';
import type { DashboardSummary } from '../contracts.js';

const patientColumns = 'id, uhid, display_name AS name, mobile, age_years AS "ageAtRegistration", sex';
const patientPredicates = {
  uhid: 'uhid = $2',
  mobile: 'mobile = $2',
  name: "lower(display_name) LIKE lower($2) || '%'",
} as const;
export type SearchKind = keyof typeof patientPredicates;

export function patientSearchSql(kind: SearchKind) {
  return `SELECT ${patientColumns} FROM his.patients
          WHERE facility_id = $1 AND ${patientPredicates[kind]}
          ORDER BY uhid LIMIT 9`;
}

export class ReadRepository {
  constructor(private readonly db: Queryable) {}

  async ready() {
    await this.db.query('SELECT 1 FROM his.facilities LIMIT 1');
  }

  async dashboard(facilityId: string) {
    return (await this.db.query<DashboardSummary>(`
      WITH scope AS (
        SELECT id,(now() AT TIME ZONE time_zone)::date AS day FROM his.facilities WHERE id=$1
      ), flow AS (
        SELECT d.name,count(*)::int AS visits
        FROM scope s
        JOIN his.op_visits v ON (v.facility_id,v.service_day)=(s.id,s.day)
        JOIN his.encounters e ON (e.facility_id,e.id)=(v.facility_id,v.encounter_id)
        JOIN his.departments d ON (d.facility_id,d.id)=(e.facility_id,e.department_id)
        GROUP BY d.id,d.name
      ), tokens AS (
        SELECT count(*) FILTER (WHERE t.status='Waiting')::int AS waiting,
          count(*) FILTER (WHERE t.status='Done')::int AS completed
        FROM scope s JOIN his.op_tokens t ON (t.facility_id,t.service_day)=(s.id,s.day)
      )
      SELECT s.day::text, coalesce((SELECT sum(visits) FROM flow),0)::int AS visits,
        tokens.waiting,tokens.completed,
        (SELECT count(*)::int FROM his.appointments a
          WHERE (a.facility_id,a.service_day)=(s.id,s.day) AND a.status<>'Cancelled') AS appointments,
        ARRAY(SELECT row_to_json(f) FROM flow f ORDER BY f.visits DESC,f.name) AS departments
      FROM scope s CROSS JOIN tokens`,[facilityId]))[0];
  }

  async patients(facilityId: string, kind: SearchKind, term: string) {
    const rows = await this.db.query<PatientSummary>(patientSearchSql(kind), [facilityId, term]);
    return { items: rows.slice(0, 8), hasMore: rows.length > 8 };
  }

  async patient(facilityId: string, id: string) {
    return (await this.db.query<PatientSummary>(`
      SELECT ${patientColumns} FROM his.patients WHERE facility_id = $1 AND id = $2
    `, [facilityId, id]))[0];
  }

  async options(facilityId: string, operational = true) {
    const departments = await this.db.query<{ id: string; name: string }>(`
      SELECT id, name FROM his.departments WHERE facility_id = $1 AND active AND (NOT $2 OR token_prefix IS NOT NULL) ORDER BY name
    `, [facilityId,operational]);
    const consultants = await this.db.query<{ id: string; name: string; departmentId: string; designation: string; room: string; newVisitMinor: number | null }>(`
      SELECT e.id, e.display_name AS name, e.department_id AS "departmentId", e.designation, e.room,
             t.amount_minor AS "newVisitMinor"
      FROM his.employees e
      JOIN his.departments d ON (d.facility_id, d.id) = (e.facility_id, e.department_id)
      LEFT JOIN his.consultation_tariffs t ON (t.facility_id, t.consultant_id, t.visit_type_id) = (e.facility_id, e.id, 'VT1')
      WHERE e.facility_id = $1 AND e.active AND e.is_consultant AND d.active AND (NOT $2 OR d.token_prefix IS NOT NULL)
      ORDER BY e.display_name
    `, [facilityId,operational]);
    const services = await this.db.query<{ id: string; code: string; name: string; standardMinor: number }>(`
      SELECT id, code, name, standard_minor AS "standardMinor"
      FROM his.services WHERE facility_id = $1 AND active ORDER BY code
    `, [facilityId]);
    return { departments, consultants, services };
  }

  async masterRoles(facilityId: string) {
    return this.db.query(`
      SELECT r.name, count(*)::int AS "assignedStaff"
      FROM his.employee_roles a JOIN his.roles r ON r.id = a.role_id
      JOIN his.employees e ON (e.facility_id, e.id) = (a.facility_id, a.employee_id)
      WHERE a.facility_id = $1 AND e.active
      GROUP BY r.name ORDER BY r.name
    `, [facilityId]);
  }

  async queue(facilityId: string, consultant: string | null) {
    const rows = await this.db.query<{
      id: string; code: string; issuedAt: Date; status: string; revision: number; visitMode: string; patientName: string;
      uhid: string; consultantId: string; consultantName: string; serviceDay: string; room: string | null; departmentName: string;
    }>(`
      SELECT t.id, t.code, t.issued_at AS "issuedAt", t.status, t.revision, v.visit_mode AS "visitMode",
             p.display_name AS "patientName", p.uhid, e.consultant_id AS "consultantId",
             doctor.display_name AS "consultantName", t.service_day::text AS "serviceDay",
             doctor.room, dept.name AS "departmentName"
      FROM his.op_tokens t
      JOIN his.facilities f ON f.id = t.facility_id
      JOIN his.op_visits v ON (v.facility_id, v.id) = (t.facility_id, t.visit_id)
      JOIN his.encounters e ON (e.facility_id, e.id) = (v.facility_id, v.encounter_id)
      JOIN his.patients p ON (p.facility_id, p.id) = (e.facility_id, e.patient_id)
      JOIN his.employees doctor ON (doctor.facility_id, doctor.id) = (e.facility_id, e.consultant_id)
      JOIN his.departments dept ON (dept.facility_id, dept.id) = (e.facility_id, e.department_id)
      WHERE t.facility_id = $1 AND t.service_day = (now() AT TIME ZONE f.time_zone)::date
        AND ($2::text IS NULL OR e.consultant_id = $2)
      ORDER BY CASE WHEN $2::text IS NOT NULL THEN CASE t.status WHEN 'Called' THEN 0 WHEN 'Waiting' THEN 1 ELSE 2 END ELSE 0 END,
        CASE WHEN $2::text IS NOT NULL AND t.status='Waiting' THEN t.queue_position END,
        t.issued_at DESC, t.id DESC LIMIT 51
    `, [facilityId, consultant]);
    return { items: rows.slice(0, 50), hasMore: rows.length > 50 };
  }
}
