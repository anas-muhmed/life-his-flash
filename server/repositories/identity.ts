import type { Database } from '../db.js';
import type { Staff } from '../domain.js';

export class IdentityRepository {
  constructor(private readonly db: Database) {}

  async credential(login: string) {
    return (await this.db.query<{ id: string; passwordHash: string; employeeId: string; facility: string; name: string }>(`
      SELECT i.id, i.password_hash AS "passwordHash", e.id AS "employeeId", e.facility_id AS facility, e.display_name AS name
      FROM his.staff_identities i
      JOIN his.employees e ON (e.facility_id, e.id) = (i.facility_id, i.employee_id)
      WHERE i.login = $1 AND e.active
    `, [login]))[0];
  }

  async startSession(hash: string, identityId: string, expiresAt: Date) {
    await this.db.transaction(tx => tx.query(`
      INSERT INTO his.staff_sessions(token_hash, identity_id, expires_at)
      VALUES ($1, $2, $3)
    `, [hash, identityId, expiresAt]));
  }

  async principal(hash: string) {
    return (await this.db.query<Staff & {login:string}>(`
      SELECT i.login, e.id, e.display_name AS "displayName", f.id AS "facilityId",
             f.name AS "facilityName", coalesce(settings.display_name,f.name) AS "hospitalName", f.time_zone AS "timeZone",
             ARRAY(
               SELECT DISTINCT p.permission
               FROM his.employee_roles r
               JOIN his.roles role ON role.id=r.role_id AND role.active
                 AND (role.facility_id IS NULL OR role.facility_id=e.facility_id)
               JOIN his.role_permissions p ON p.role_id = r.role_id
               WHERE (r.facility_id, r.employee_id) = (e.facility_id, e.id)
               ORDER BY p.permission
             ) AS permissions
      FROM his.staff_sessions s
      JOIN his.staff_identities i ON i.id = s.identity_id
      JOIN his.employees e ON (e.facility_id, e.id) = (i.facility_id, i.employee_id)
      JOIN his.facilities f ON f.id = e.facility_id
      LEFT JOIN his.hospital_settings settings ON settings.facility_id = f.id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND e.active
    `, [hash]))[0];
  }

  async endSession(hash: string) {
    await this.db.transaction(tx => tx.query('UPDATE his.staff_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [hash]));
  }
}
