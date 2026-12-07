import type { Database } from '../db.js';
import { DomainError } from '../domain.js';
import { DepartmentRepository } from '../repositories/departments.js';
import type { DepartmentFields } from '../repositories/departments.js';

import { validMasterCode } from '../master-rules.js';

const centerUnavailable=()=>new DomainError(409,'DEPARTMENT_CENTER_UNAVAILABLE','Select an active service center in this facility.');

export class DepartmentService {
  constructor(private readonly db: Database) {}

  async list(facility: string, search: string, after: string) {
    const repo=new DepartmentRepository(this.db);
    const [rows,totals,centers]=await Promise.all([repo.list(facility,search.trim(),after),repo.totals(facility),repo.centers(facility)]);
    const items=rows.slice(0,25);
    return {items,totals,centers,next:rows.length>25?items[24].code:null};
  }

  async create(facility: string, input: Omit<DepartmentFields,'type'> & {type?:DepartmentFields['type']}, active: boolean) {
    const fields=this.fields({...input,type:input.type??null});
    return this.write(async repo=>{
      if(!await repo.eligibleCenter(facility,fields.scId)) throw centerUnavailable();
      return repo.create(facility,fields,active);
    });
  }

  async change(facility: string, id: string, revision: number, input: (Omit<DepartmentFields,'type'> & {type?:DepartmentFields['type'];active?:boolean})|boolean) {
    return this.write(async repo=>{
      const record=await repo.lock(facility,id);
      if(!record) throw new DomainError(404,'DEPARTMENT_NOT_FOUND','Department not found.');
      const fields=typeof input==='boolean'?input:this.fields({...input,type:input.type===undefined?record.type as DepartmentFields['type']:input.type},record.code);
      if(typeof fields==='boolean' && record.active===fields) return {id,revision:record.revision};
      if(record.revision!==revision) throw new DomainError(409,'DEPARTMENT_CHANGED','This record changed. Reload the list and try again.');
      if(typeof fields==='boolean') {
        if(fields && (!record.scId || !await repo.eligibleCenter(facility,record.scId))) throw centerUnavailable();
        return repo.setActive(facility,id,fields);
      }
      if(!await repo.eligibleCenter(facility,fields.scId)) throw centerUnavailable();
      return repo.edit(facility,id,fields,typeof input==='object'?input.active:undefined);
    });
  }

  private fields(input: DepartmentFields, previous?:string): DepartmentFields {
    const code=input.code.trim().toUpperCase(), name=input.name.trim(), hod=input.hod.trim();
    if(!validMasterCode(code,previous) || !name || /[\x00-\x1f\x7f]/.test(name+hod)) {
      throw new DomainError(400,'INVALID_DEPARTMENT','Enter a valid code, a department name and a plain-text head of department.');
    }
    return {code,name,hod,type:input.type,scId:input.scId};
  }

  private async write<T>(change: (repo:DepartmentRepository)=>Promise<T>) {
    try { return await this.db.transaction(tx=>change(new DepartmentRepository(tx))); }
    catch(error) {
      const {constraint}=error as {constraint?:string};
      if(constraint==='departments_facility_code') throw new DomainError(409,'DUPLICATE_CODE','This code already exists at this facility.');
      if(constraint==='departments_facility_name') throw new DomainError(409,'DUPLICATE_NAME','This name already exists at this facility.');
      if(constraint==='department_has_staff') throw new DomainError(409,'DEPARTMENT_IN_USE','This department has staff assignments. Review them before deactivating.');
      if(constraint==='service_center_active_dependency') throw centerUnavailable();
      throw error;
    }
  }
}
