import type { Database } from '../db.js';
import { DomainError } from '../domain.js';
import { AdministrationGroupRepository, ledgerMappings } from '../repositories/administration-groups.js';
import type { AdministrationGroupFields } from '../repositories/administration-groups.js';

const stale=()=>new DomainError(409,'GROUP_CHANGED','This group changed. Reopen Group Master and try again.');

export class AdministrationGroupService {
  constructor(private readonly db:Database) {}

  workspace(facility:string) {
    return new AdministrationGroupRepository(this.db).workspace(facility);
  }

  async save(facility:string,input:AdministrationGroupFields,edit?:{id:string;revision:number}) {
    const {gtype,parentId,active,opInc,ipInc,opDisc,ipDisc}=input;
    const code=input.code.trim().toUpperCase();
    const name=input.name.trim().replace(/\s+/gu,' ');
    if(code.length<2 || code.length>16 || !/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(code) ||
      !name || /[\x00-\x1f\x7f]/.test(input.name)) {
      throw new DomainError(400,'INVALID_GROUP_FIELDS','Enter a name and a code using letters, numbers and single hyphens.');
    }
    if(gtype==='Billing Group' && parentId) {
      throw new DomainError(409,'BILLING_GROUP_TOP_LEVEL','Billing Groups must be top-level.');
    }
    const entry={gtype,code,name,parentId,active,opInc,ipInc,opDisc,ipDisc};
    try {
      return await this.db.transaction(async tx=>{
        const repo=new AdministrationGroupRepository(tx);
        const current=edit?await repo.find(facility,edit.id):undefined;
        if(edit && !current) throw new DomainError(404,'GROUP_NOT_FOUND','This group was not found in your facility.');
        if(edit && current?.revision!==edit.revision) throw stale();
        const changed=ledgerMappings.filter(key=>entry[key]&&entry[key]!==current?.[key]);
        if(changed.length) {
          const options=await repo.ledgerOptions([...new Set(changed.map(key=>entry[key]!))]);
          for(const key of changed) {
            const option=options.find(item=>item.id===entry[key]);
            if(!option?.active || !(key.endsWith('Inc')?option.income:option.discount)) {
              throw new DomainError(409,'GROUP_LEDGER_UNAVAILABLE','Choose an active ledger from the matching account list.');
            }
          }
        }
        if(!edit) return repo.create(facility,entry);
        const saved=await repo.edit(facility,edit.id,edit.revision,entry);
        if(!saved) throw stale();
        return saved;
      });
    } catch(error) {
      const {constraint}=error as {constraint?:string};
      switch(constraint) {
        case 'administration_group_code':
          throw new DomainError(409,'GROUP_CODE_EXISTS','This group code already exists in your facility.');
        case 'administration_group_sibling_name':
          throw new DomainError(409,'GROUP_NAME_EXISTS','This name already exists at the same level and group type.');
        case 'administration_group_billing_root':
          throw new DomainError(409,'BILLING_GROUP_TOP_LEVEL','Billing Groups must be top-level.');
        case 'administration_group_cycle':
        case 'administration_group_parent_not_self':
          throw new DomainError(409,'GROUP_CYCLE','A group cannot be placed under itself or one of its subgroups.');
        case 'administration_group_parent':
          throw new DomainError(409,'GROUP_PARENT_UNAVAILABLE','Choose a parent of the same type in this facility. A group with subgroups cannot change type until they are moved.');
        case 'administration_group_active_parent':
          throw new DomainError(409,'GROUP_STATUS_CONFLICT','An active group needs an active parent. Deactivate or move active subgroups before deactivating their parent.');
        default: throw error;
      }
    }
  }
}
