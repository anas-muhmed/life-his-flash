import type { Database } from '../db.js';
import { DomainError } from '../domain.js';
import type { Staff } from '../domain.js';
import { QueueRepository } from '../repositories/queue.js';
import type { QueueAction } from '../repositories/queue.js';
import { SchedulingRepository } from '../repositories/scheduling.js';

export class QueueService {
  constructor(private readonly db:Database) {}

  async change(actor:Staff, input:{consultantId:string; tokenId:string; revision:number; action:QueueAction|'Call next'},requestId:string) {
    const facility=actor.facilityId;
    return this.db.transaction(async tx=>{
      const schedules=new SchedulingRepository(tx);
      const {today}=await schedules.window(facility);
      await schedules.lock(JSON.stringify(['queue',facility,today,input.consultantId]));
      const repository=new QueueRepository(tx);
      const token=await repository.token(facility,today,input.consultantId,input.tokenId);
      if (!token) throw new DomainError(404,'TOKEN_NOT_FOUND','Token not found in today’s consultant queue.');
      const action=input.action==='Call next'?'Call':input.action;
      const requiredStatus=action==='Done'?'Called':'Waiting';
      if (token.revision!==input.revision || token.status!==requiredStatus) {
        throw new DomainError(409,'TOKEN_CHANGED','The token changed. Reload the queue and review its current status.');
      }
      if (input.action==='Call next') {
        const first=await repository.firstWithStatus(facility,today,input.consultantId,'Waiting');
        if (first?.id!==token.id) throw new DomainError(409,'QUEUE_CHANGED','The next waiting token changed. Review the queue.');
      }
      if (action==='Call' && await repository.firstWithStatus(facility,today,input.consultantId,'Called')) {
        throw new DomainError(409,'TOKEN_ALREADY_CALLED','Finish the currently called token before calling another.');
      }
      return repository.update(facility,token.id,action,actor.id,requestId);
    });
  }
}
