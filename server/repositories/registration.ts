import type { Queryable } from '../db.js';
import type { Registration } from '../domain.js';

interface RegistrationRow {
  patientId: string;
  uhid: string;
  name: string;
  mobile: string;
  age: number;
  sex: string;
  encounterId: string;
  visitId: string;
  tokenId: string;
  tokenCode: string;
  serviceDay: string;
  issuedAt: Date;
  consultantId: string;
  consultantName: string;
}

export class RegistrationRepository {
  constructor(private readonly db: Queryable) {}

  async claim(facility: string, employee: string, key: string, hash: string) {
    const rows = await this.db.query(`
      INSERT INTO his.registration_commands(facility_id, employee_id, command_key, body_hash)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (facility_id, employee_id, command_key) DO NOTHING
      RETURNING command_key
    `, [facility, employee, key, hash]);
    return rows.length === 1;
  }

  async claimed(facility: string, employee: string, key: string) {
    return (await this.db.query<{ bodyHash: string; tokenId: string | null }>(`
      SELECT body_hash AS "bodyHash", token_id AS "tokenId" FROM his.registration_commands
      WHERE facility_id = $1 AND employee_id = $2 AND command_key = $3
    `, [facility, employee, key]))[0];
  }

  async context(facility: string, department: string, consultant: string) {
    return (await this.db.query<{ day: string; year: string; tokenPrefix: string }>(
      'SELECT day, year, token_prefix AS "tokenPrefix" FROM his.registration_context($1, $2, $3)',
      [facility, department, consultant],
    ))[0];
  }

  async insertPatient(facility: string, form: Registration, ageAsOf: string, year: string) {
    return (await this.db.query<{ id: string; uhid: string; name: string }>(`
      INSERT INTO his.patients(
        facility_id, uhid, first_name, last_name, mobile, age_years, age_as_of,
        birth_date, sex, address, category, blood_group
      )
      SELECT $1, 'LH-' || $2 || '-' || lpad(n.n::text, greatest(5, length(n.n::text)), '0'),
             $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
      FROM (SELECT nextval('his.uhid_number') AS n) n
      RETURNING id, uhid, display_name AS name
    `,
    [facility, year, form.firstName, form.lastName, form.mobile, form.age, ageAsOf,
      form.birthDate ?? null, form.sex, form.address, form.category, form.bloodGroup ?? null]))[0];
  }

  async insertEncounter(facility: string, patient: string, form: Pick<Registration,'departmentId' | 'consultantId'>, day: string, actor: string, appointment?: string) {
    return (await this.db.query<{ id: string }>(`
      INSERT INTO his.encounters(facility_id, patient_id, department_id, consultant_id, service_day, opened_by, appointment_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id
    `, [facility, patient, form.departmentId, form.consultantId, day, actor, appointment ?? null]))[0].id;
  }

  async insertVisit(facility: string, encounter: string, day: string, mode: Registration['visitMode']) {
    return (await this.db.query<{ id: string }>(`
      INSERT INTO his.op_visits(facility_id, encounter_id, service_day, visit_mode)
      VALUES ($1, $2, $3, $4) RETURNING id
    `, [facility, encounter, day, mode]))[0].id;
  }

  async insertToken(facility: string, visit: string, day: string, prefix: string) {
    return (await this.db.query<{ id: string; code: string; issuedAt: Date }>(`
      INSERT INTO his.op_tokens(facility_id, visit_id, service_day, code)
      VALUES ($1, $2, $3, $4 || '-' || nextval('his.op_token_number')::text)
      RETURNING id, code, issued_at AS "issuedAt"
    `, [facility, visit, day, prefix]))[0];
  }

  async audit(facility: string, employee: string, patient: string, correlationId: string) {
    await this.db.query(`
      INSERT INTO his.audit_events(facility_id, actor_id, action, resource_id, correlation_id)
      VALUES ($1, $2, 'op.registration.created', $3, $4)
    `, [facility, employee, patient, correlationId]);
  }

  async complete(facility: string, employee: string, key: string, token: string) {
    await this.db.query(`
      UPDATE his.registration_commands SET token_id = $4
      WHERE facility_id = $1 AND employee_id = $2 AND command_key = $3
    `, [facility, employee, key, token]);
  }

  async result(facility: string, tokenId: string) {
    return (await this.db.query<RegistrationRow>(`
      SELECT p.id AS "patientId", p.uhid, p.display_name AS name, p.mobile, p.age_years AS age, p.sex,
             e.id AS "encounterId", v.id AS "visitId", t.id AS "tokenId", t.code AS "tokenCode",
             t.service_day::text AS "serviceDay", t.issued_at AS "issuedAt",
             doctor.id AS "consultantId", doctor.display_name AS "consultantName"
      FROM his.op_tokens t
      JOIN his.op_visits v ON (v.facility_id, v.id) = (t.facility_id, t.visit_id)
      JOIN his.encounters e ON (e.facility_id, e.id) = (v.facility_id, v.encounter_id)
      JOIN his.patients p ON (p.facility_id, p.id) = (e.facility_id, e.patient_id)
      JOIN his.employees doctor ON (doctor.facility_id, doctor.id) = (e.facility_id, e.consultant_id)
      WHERE t.facility_id = $1 AND t.id = $2
    `, [facility, tokenId]))[0];
  }
}
