import type { Database } from '../db.js';
import { DomainError } from '../domain.js';
import { ServiceCenterRepository } from '../repositories/service-centers.js';
import type { CenterFields } from '../repositories/service-centers.js';

import { validMasterCode } from '../master-rules.js';

export class ServiceCenterService {
  constructor(private readonly db: Database) {}

  async list(facility: string, search: string, after: string) {
    const repository = new ServiceCenterRepository(this.db);
    const [rows, totals] = await Promise.all([repository.list(facility,search.trim(),after), repository.totals(facility)]);
    const items = rows.slice(0,25);
    return {items, totals, next: rows.length > 25 ? items[24].code : null};
  }

  private fields(value: Omit<CenterFields,'active'> & {active?:boolean}, previous?:string) {
    const code = value.code.trim().toUpperCase();
    const name = value.name.trim();
    const location = value.location.trim();
    if (!validMasterCode(code,previous) || !name || /[\x00-\x1f\x7f]/.test(name+location)) {
      throw new DomainError(400,'INVALID_CENTER','Enter a valid code and a non-empty name. Use plain text for location.');
    }
    return {code,name,location,type:value.type,active:value.active};
  }

  async create(facility: string, value: CenterFields) {
    const fields = this.fields(value);
    return this.write(repo => repo.create(facility,{...fields,active:value.active}));
  }

  async change(facility: string, id: string, revision: number, value: (Omit<CenterFields,'active'> & {active?:boolean}) | boolean) {
    return this.write(async repo => {
      const record = await repo.lock(facility,id);
      if (!record) throw new DomainError(404,'CENTER_NOT_FOUND','Service center not found.');
      if (typeof value === 'boolean' && record.active === value) return {id,revision:record.revision};
      if (record.revision !== revision) throw new DomainError(409,'CENTER_CHANGED','This record changed. Refresh the list and try again.');
      return typeof value === 'boolean' ? repo.setActive(facility,id,value) : repo.edit(facility,id,this.fields(value,record.code));
    });
  }

  private async write<T>(operation: (repository: ServiceCenterRepository) => Promise<T>) {
    try {
      return await this.db.transaction(tx => operation(new ServiceCenterRepository(tx)));
    } catch (error) {
      const {constraint} = error as {constraint?: string};
      if (constraint === 'service_centers_facility_code') throw new DomainError(409,'DUPLICATE_CODE','This code already exists at this facility.');
      if (constraint === 'service_centers_facility_name') throw new DomainError(409,'DUPLICATE_NAME','This name already exists at this facility.');
      if (constraint === 'service_center_active_dependency') throw new DomainError(409,'CENTER_IN_USE','An active department or service uses this center.');
      throw error;
    }
  }
}
