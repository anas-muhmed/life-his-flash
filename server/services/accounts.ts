import type { Database } from '../db.js';
import { DomainError } from '../domain.js';
import { AccountsRepository } from '../repositories/accounts.js';
import type { AccountFields, LedgerFields } from '../repositories/accounts.js';

const controls=/[\x00-\x1f\x7f]/;
const cleanName=(value:string)=>value.trim().replace(/\s+/gu,' ');
const missing=()=>new DomainError(404,'ACCOUNT_RECORD_NOT_FOUND','This account master record was not found.');
const changed=()=>new DomainError(409,'ACCOUNT_RECORD_CHANGED','This record changed. Reload the workspace and try again.');
const rootLocked=()=>new DomainError(409,'ACCOUNT_ROOT_LOCKED','The four system groups cannot be edited.');

function fields(input:AccountFields) {
  const code=input.code.trim().toUpperCase(),name=cleanName(input.name);
  if(!/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(code) || !name || controls.test(input.name)) {
    throw new DomainError(400,'INVALID_ACCOUNT_FIELDS','Enter a name and a 2–16 character code using letters, numbers or hyphens.');
  }
  return {code,name,active:input.active,sort:input.sort};
}

export class AccountsService {
  constructor(private readonly db:Database) {}

  async groups() {
    const repo=new AccountsRepository(this.db);
    const [groups,ledgerCounts]=await Promise.all([repo.groups(),repo.ledgerCounts()]);
    return {groups,ledgerCounts};
  }
  ledgerWorkspace() { return new AccountsRepository(this.db).ledgerWorkspace(); }

  createGroup(input:AccountFields & {parentId:string}) {
    const value=fields(input);
    return this.write('group',repo=>repo.createGroup(value,input.parentId));
  }

  editGroup(id:string, revision:number, input:AccountFields & {parentId?:string}) {
    const value=fields(input);
    return this.write('group',async repo=>{
      const updated=await repo.editGroup(id,revision,{...value,parentId:input.parentId});
      if(updated) return updated;
      const group=await repo.group(id);
      if(!group) throw missing();
      if(group.rootKind) throw rootLocked();
      throw changed();
    });
  }

  saveLedger(input:Omit<LedgerFields,'address'> & {address?:string}, id?:string, revision?:number) {
    const address=input.address?.trim().replace(/\r\n/g,'\n');
    if(/[\x00-\x09\x0b-\x1f\x7f]/.test(address??'')) {
      throw new DomainError(400,'INVALID_LEDGER_ADDRESS','Enter plain text for the address.');
    }
    const value={...input,...fields(input),address,
      pan:input.pan?.trim().toUpperCase(),gst:input.gst?.trim().toUpperCase(),
      bank:input.bank?.replace(/\s/g,''),ifsc:input.ifsc?.trim().toUpperCase()};
    return this.write('ledger',async repo=>{
      if(id===undefined || revision===undefined) return repo.createLedger({...value,address:address??''});
      const ledger=await repo.editLedger(id,revision,value);
      if(ledger) return ledger;
      if(!await repo.ledgerExists(id)) throw missing();
      throw changed();
    });
  }

  recordExport(format:'pdf'|'xlsx') {
    return this.write('ledger',repo=>repo.recordExport(format));
  }

  createType(raw:string) {
    const name=cleanName(raw);
    if(!name || controls.test(raw)) throw new DomainError(400,'INVALID_ACCOUNT_TYPE','Enter an account type name.');
    return this.write('type',repo=>repo.createType(name));
  }

  private async write<T>(kind:'group'|'ledger'|'type', operation:(repo:AccountsRepository)=>Promise<T>) {
    try { return await this.db.transaction(tx=>operation(new AccountsRepository(tx))); }
    catch(error) {
      const {constraint,code}=error as {constraint?:string;code?:string};
      if(constraint==='account_group_cycle'||constraint==='account_group_parent_not_self') {
        throw new DomainError(409,'ACCOUNT_GROUP_CYCLE','A group cannot sit under itself or one of its subgroups.');
      }
      if(kind==='ledger'&&code==='23514') {
        throw new DomainError(400,'INVALID_LEDGER_DETAILS','Check the PAN, GSTIN, bank account and IFSC fields.');
      }
      if(constraint==='account_group_code'||constraint==='account_ledger_code') {
        throw new DomainError(409,'ACCOUNT_CODE_EXISTS','This code already exists in this master.');
      }
      if(constraint==='account_group_sibling_name'||constraint==='account_ledger_name') {
        throw new DomainError(409,'ACCOUNT_NAME_EXISTS',kind==='group'?'This name already exists under the same parent.':'This ledger name already exists.');
      }
      if(constraint==='account_group_root_locked') throw rootLocked();
      if(constraint==='account_group_active_parent'||constraint==='account_ledger_active_group') {
        if(kind==='group') {
          throw new DomainError(409,'ACCOUNT_GROUP_STATUS_CONFLICT','An active group needs an active parent. Before deactivating a group, deactivate its active subgroups and ledgers.');
        }
        throw new DomainError(409,'LEDGER_GROUP_INACTIVE','An active ledger needs an active group.');
      }
      if(constraint==='account_group_parent_exists'||constraint==='account_groups_parent_id_fkey'||constraint==='ledgers_group_id_fkey') {
        throw new DomainError(409,'ACCOUNT_GROUP_UNAVAILABLE','Select a group from this hospital’s chart.');
      }
      if(constraint==='ledgers_account_type_id_fkey') {
        throw new DomainError(409,'ACCOUNT_TYPE_UNAVAILABLE','Select an account type from this hospital.');
      }
      throw error;
    }
  }
}
