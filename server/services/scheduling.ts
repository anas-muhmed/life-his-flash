import type { Database } from '../db.js';
import { DomainError } from '../domain.js';
import type { Staff } from '../domain.js';
import { ReadRepository } from '../repositories/reads.js';
import { RegistrationRepository } from '../repositories/registration.js';
import { SchedulingRepository } from '../repositories/scheduling.js';

const conflict = (code:string, message:string) => new DomainError(409,code,message);
const missingAppointment = () => new DomainError(404,'APPOINTMENT_NOT_FOUND','Appointment not found.');
function dayInWindow(day:string, today:string, lastDay:string) {
  const value = new Date(day+'T00:00:00.000Z');
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0,10)===day && day>=today && day<=lastDay;
}

export class SchedulingService {
  constructor(private readonly db:Database) {}

  async schedule(actor:Staff, requestedDay?:string) {
    const repo = new SchedulingRepository(this.db);
    const window = await repo.window(actor.facilityId);
    const day = requestedDay ?? window.today;
    if (!dayInWindow(day,window.today,window.lastDay)) {
      throw new DomainError(400,'INVALID_SCHEDULE_DAY','Select a date in the displayed scheduling window.');
    }
    const [consultants,appointments] = await Promise.all([repo.doctors(actor.facilityId,day),repo.list(actor.facilityId,day)]);
    return {...window,day,consultants,appointments};
  }

  async book(actor:Staff, input:{patientId:string; slotId:string}, key:string, requestId:string) {
    const {facilityId,id:actorId}=actor;
    try {
      return await this.db.transaction(async tx=>{
        const repo=new SchedulingRepository(tx);
        await repo.lock(JSON.stringify(['book',facilityId,actorId,key]));
        const replay=await repo.booking(facilityId,actorId,key);
        if (replay) {
          if (replay.patientId!==input.patientId || replay.slotId!==input.slotId) {
            throw conflict('IDEMPOTENCY_CONFLICT','This booking key belongs to another appointment.');
          }
          return {appointment:replay,replayed:true};
        }
        const slot=await repo.slot(facilityId,input.slotId);
        if (!slot) throw new DomainError(404,'SLOT_NOT_FOUND','Schedule slot not found.');
        if (!slot.isOpen || !slot.tokenPrefix || slot.day<slot.today || slot.day>slot.lastDay) throw conflict('SLOT_UNAVAILABLE','This consultant or slot is unavailable.');
        const patient=await new ReadRepository(tx).patient(facilityId,input.patientId);
        if (!patient) throw new DomainError(404,'PATIENT_NOT_FOUND','Patient not found.');
        const id=await repo.book(facilityId,patient.id,input.slotId,slot.consultantId,slot.day,key,actorId);
        await repo.audit(facilityId,id,'Booked',actorId,requestId);
        return {appointment:await repo.appointment(facilityId,id),replayed:false};
      });
    } catch(error) {
      const err=error as {code?:string;constraint?:string};
      if(err.code==='23505' && err.constraint==='appointments_active_slot') {
        throw conflict('SLOT_TAKEN','Another appointment already holds this slot. Refresh and select another.');
      }
      if(err.code==='23505' && err.constraint==='appointments_active_consultant_patient_day') {
        throw conflict('PATIENT_ALREADY_BOOKED','This patient already has an appointment with this consultant on that date.');
      }
      throw error;
    }
  }

  async cancel(actor:Staff,id:string,requestId:string) {
    return this.db.transaction(async tx=>{
      const repo=new SchedulingRepository(tx);
      const current=await repo.appointment(actor.facilityId,id,true);
      if (!current) throw missingAppointment();
      if (current.status==='Cancelled') return current;
      if (current.status!=='Booked') throw conflict('APPOINTMENT_NOT_BOOKED','Only a booked appointment can be cancelled.');
      const {today}=await repo.window(actor.facilityId);
      if (current.day<today) throw conflict('CANCELLATION_DAY_PASSED','This synthetic workflow closes cancellation after the appointment date.');
      await repo.setStatus(actor.facilityId,id,'Cancelled');
      await repo.audit(actor.facilityId,id,'Cancelled',actor.id,requestId);
      return {...current,status:'Cancelled' as const};
    });
  }

  async checkIn(actor:Staff,id:string,requestId:string) {
    return this.db.transaction(async tx=>{
      const {facilityId,id:actorId}=actor;
      const repo=new SchedulingRepository(tx);
      const appointment=await repo.appointment(facilityId,id,true);
      if (!appointment) throw missingAppointment();
      if (appointment.status==='Checked-in') {
        const prior=await repo.checkInResult(facilityId,id);
        if (!prior) throw new Error('Missing committed appointment check-in');
        return {appointment,...prior,replayed:true};
      }
      if (appointment.status!=='Booked') throw conflict('APPOINTMENT_NOT_BOOKED','Only a booked appointment can check in.');
      const slot=await repo.slot(facilityId,appointment.slotId);
      if (!slot?.isOpen || !slot.tokenPrefix) throw conflict('SLOT_UNAVAILABLE','The consultant is unavailable for this appointment.');
      if (slot.day!==slot.today) throw conflict('CHECK_IN_WRONG_DAY','Check-in is available on the scheduled facility date.');
      const registration=new RegistrationRepository(tx);
      const encounterId=await registration.insertEncounter(facilityId,appointment.patientId,slot,slot.day,actorId,id);
      const visitId=await registration.insertVisit(facilityId,encounterId,slot.day,'Appointment');
      const token=await registration.insertToken(facilityId,visitId,slot.day,slot.tokenPrefix);
      await repo.setStatus(facilityId,id,'Checked-in');
      await repo.audit(facilityId,id,'Checked-in',actorId,requestId);
      return {appointment:{...appointment,status:'Checked-in' as const},encounterId,visitId,
        tokenId:token.id,code:token.code,replayed:false};
    });
  }
}
