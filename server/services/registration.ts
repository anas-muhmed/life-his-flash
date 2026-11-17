import { createHash } from 'node:crypto';
import type { Database } from '../db.js';
import { DomainError } from '../domain.js';
import type { Registration, RegistrationResult, Staff } from '../domain.js';
import { RegistrationRepository } from '../repositories/registration.js';

const invalid = (message: string) => new DomainError(400, 'INVALID_REGISTRATION', message);

export function mobileNumber(value: string) {
  const normalized = value.trim().replace(/[ -]/g, '');
  return normalized.length === 10 && /^\d+$/.test(normalized) ? normalized : null;
}

function clean(form: Registration): Registration {
  const firstName = form.firstName.trim().replace(/\s+/g, ' ');
  const lastName = form.lastName.trim().replace(/\s+/g, ' ');
  const mobile = mobileNumber(form.mobile);
  if (!firstName) throw invalid('Enter the first name.');
  if (!mobile) throw invalid('Enter a valid 10-digit mobile number.');
  const birthDate = form.birthDate;
  if (birthDate) {
    const date = new Date(birthDate + 'T00:00:00.000Z');
    if (birthDate.startsWith('0000') || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate) {
      throw invalid('Enter a valid calendar date of birth.');
    }
  }
  return {
    firstName, lastName, mobile, age: form.age, birthDate, sex: form.sex, address: form.address.trim(),
    category: form.category, bloodGroup: form.bloodGroup, departmentId: form.departmentId,
    consultantId: form.consultantId, visitMode: form.visitMode,
  };
}

export class RegistrationService {
  constructor(private readonly db: Database) {}

  async register(actor: Staff, request: Registration, key: string, correlationId: string) {
    const form = clean(request);
    const hash = createHash('sha256').update(JSON.stringify(form)).digest('hex');
    return this.db.transaction(async tx => {
      const repository = new RegistrationRepository(tx);
      let replayed = false;
      let tokenId: string;
      if (await repository.claim(actor.facilityId, actor.id, key, hash)) {
        const verified = await repository.context(actor.facilityId, form.departmentId, form.consultantId);
        if (!verified?.tokenPrefix) throw new DomainError(409, 'CONSULTANT_UNAVAILABLE', 'Select an active consultant in this department.');
        if (form.birthDate && form.birthDate > verified.day) throw invalid('Date of birth cannot be in the future.');
        const patient = await repository.insertPatient(actor.facilityId, form, verified.day, verified.year);
        const encounter = await repository.insertEncounter(actor.facilityId, patient.id, form, verified.day, actor.id);
        const visit = await repository.insertVisit(actor.facilityId, encounter, verified.day, form.visitMode);
        const token = await repository.insertToken(actor.facilityId, visit, verified.day, verified.tokenPrefix);
        await repository.audit(actor.facilityId, actor.id, patient.id, correlationId);
        await repository.complete(actor.facilityId, actor.id, key, token.id);
        tokenId = token.id;
      } else {
        const previous = await repository.claimed(actor.facilityId, actor.id, key);
        if (!previous?.tokenId || previous.bodyHash !== hash) {
          throw new DomainError(409, 'IDEMPOTENCY_CONFLICT', 'This submission key already belongs to another registration.');
        }
        tokenId = previous.tokenId;
        replayed = true;
      }

      const row = await repository.result(actor.facilityId, tokenId);
      if (!row) throw new Error('Registration result unavailable within transaction');
      const result: RegistrationResult = {
        patient: { id: row.patientId, uhid: row.uhid, name: row.name, mobile: row.mobile, ageAtRegistration: row.age, sex: row.sex },
        encounterId: row.encounterId,
        visitId: row.visitId,
        token: { id: row.tokenId, code: row.tokenCode, day: row.serviceDay, issuedAt: row.issuedAt.toISOString(), status: 'Waiting' },
        consultant: { id: row.consultantId, name: row.consultantName },
      };
      return { result, replayed };
    });
  }
}
