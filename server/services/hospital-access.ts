import type { Database, Queryable } from '../db.js';
import { DomainError } from '../domain.js';
import type { Staff } from '../domain.js';
import { delegableKeys, features, patientChartPermission } from '../features.js';

type Role = {id:string;name:string;description:string;active:boolean;revision:number;editable:boolean;permissions:string[]};
export type RoleInput = {name:string;description:string;active:boolean;revision?:number;permissions:string[]};
const denied = () => new DomainError(403,'ACCESS_DENIED','The requested role or permission is outside your authority.');

export class HospitalAccess {
  constructor(private readonly db: Database) {}
  private managed(staff: Staff) {
    return [...delegableKeys(staff.permissions),patientChartPermission];
  }

  async list(staff: Staff) {
    const roles=this.db.query<Role>(`
      SELECT r.id,r.name,r.description,r.active,r.revision,r.facility_id IS NOT NULL AS editable,
        ARRAY(SELECT p.permission FROM his.role_permissions p WHERE p.role_id=r.id ORDER BY p.permission) AS permissions
      FROM his.roles r WHERE r.facility_id=$1 OR r.facility_id IS NULL ORDER BY r.name,r.id`,[staff.facilityId]);
    const employees=this.db.query(`
      SELECT e.id,e.display_name AS "name",e.active,
        ARRAY(SELECT er.role_id FROM his.employee_roles er WHERE (er.facility_id,er.employee_id)=(e.facility_id,e.id)
          ORDER BY er.role_id) AS "roleIds"
      FROM his.employees e JOIN his.staff_identities i ON (i.facility_id,i.employee_id)=(e.facility_id,e.id)
      WHERE e.facility_id=$1 ORDER BY e.display_name,e.id`,[staff.facilityId]);
    return {modules:features,delegable:this.managed(staff),roles:await roles,employees:await employees};
  }

  async save(staff: Staff, id: string | null, input: RoleInput) {
    const name=input.name.trim(), description=input.description.trim();
    if(!name) throw new DomainError(400,'INVALID_ROLE','Enter a role name.');
    const allowed=new Set(this.managed(staff));
    const requested=[...new Set(input.permissions)];
    if(requested.some(key=>!allowed.has(key))) throw denied();
    try {
      return await this.db.transaction(async tx=>{
        await this.lock(tx,staff.facilityId);
        let current: Role|undefined;
        if(id) {
          current=await this.scopedRole(tx,staff.facilityId,id);
          if(current.permissions.some(key=>!allowed.has(key))) throw denied();
          if(input.revision!==current.revision) throw new DomainError(409,'STALE_ROLE','Reload the current role before editing.');
          await tx.query('UPDATE his.roles SET name=$3,description=$4,active=$5,revision=revision+1 WHERE facility_id=$1 AND id=$2',
            [staff.facilityId,id,name,description,input.active]);
        } else {
          if(!input.active) throw new DomainError(400,'INVALID_ROLE','Create the role before deactivating it.');
          [{id}]=await tx.query<{id:string}>(`INSERT INTO his.roles(id,facility_id,name,description)
            VALUES ('hospital-'||gen_random_uuid()::text,$1,$2,$3) RETURNING id`,[staff.facilityId,name,description]);
        }
        const remove=(current?.permissions??[]).filter(key=>!requested.includes(key));
        const add=requested.filter(key=>!(current?.permissions??[]).includes(key));
        if(remove.length) await tx.query('DELETE FROM his.role_permissions WHERE role_id=$1 AND permission=ANY($2::text[])',[id,remove]);
        if(add.length) await tx.query('INSERT INTO his.role_permissions(role_id,permission) SELECT $1,unnest($2::text[])',[id,add]);
        return {id};
      });
    } catch(error) {
      if((error as {constraint?:string}).constraint==='hospital_role_names') {
        throw new DomainError(409,'ROLE_EXISTS','A role with this name already exists in this facility.');
      }
      throw error;
    }
  }

  async assign(staff: Staff, employeeId: string, roleId: string, assigned: boolean) {
    if(employeeId===staff.id) throw denied();
    return this.db.transaction(async tx=>{
      await this.lock(tx,staff.facilityId);
      const role=await this.scopedRole(tx,staff.facilityId,roleId);
      const allowed=new Set(this.managed(staff));
      if(role.permissions.some(key=>!allowed.has(key)) || (assigned && !role.active)) throw denied();
      const [employee]=await tx.query(`
        SELECT e.id FROM his.employees e JOIN his.staff_identities i ON (i.facility_id,i.employee_id)=(e.facility_id,e.id)
        WHERE e.facility_id=$1 AND e.id=$2 AND (e.active OR NOT $3::boolean)`,[staff.facilityId,employeeId,assigned]);
      if(!employee) throw denied();
      const sql=assigned
        ? 'INSERT INTO his.employee_roles(facility_id,employee_id,role_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING'
        : 'DELETE FROM his.employee_roles WHERE facility_id=$1 AND employee_id=$2 AND role_id=$3';
      await tx.query(sql,[staff.facilityId,employeeId,roleId]);
      return {assigned};
    });
  }

  private async lock(tx: Queryable, facility: string) {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('his:hospital-role:'||$1,0))",[facility]);
  }

  private async scopedRole(tx: Queryable, facility: string, id: string) {
    const [role]=await tx.query<Role>(`
      SELECT r.id,r.active,r.revision,
        ARRAY(SELECT p.permission FROM his.role_permissions p WHERE p.role_id=r.id) AS permissions
      FROM his.roles r WHERE r.facility_id=$1 AND r.id=$2`,[facility,id]);
    if(!role) throw denied();
    return role;
  }
}
