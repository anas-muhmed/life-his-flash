import { centerTypes, departmentTypes } from './master-rules.js';
import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';

const id = Type.String({ format: 'uuid' });
const code = Type.String({ minLength: 1, maxLength: 20, pattern: '^[A-Z0-9-]+$' });
const label = Type.String();
const nonnegative = Type.Integer({ minimum: 0 });
const options = { additionalProperties: false };
const textEntry = (maxLength: number, minLength = 0) => Type.String({
  minLength, maxLength, pattern: '^[^\\u0000-\\u001F\\u007F]*$',
});
const strings = <T extends string[]>(...values: T) => Type.Unsafe<T[number]>({ type: 'string', enum: values });
export const signIn = Type.Object({
  login: Type.String({ minLength: 1, maxLength: 150 }),
  password: Type.String({ minLength: 1, maxLength: 256 }),
}, options);
export const staff = Type.Object({
  tenantId: Type.Optional(id),
  id: label, displayName: label, facilityId: label, facilityName: label, hospitalName: label, timeZone: label, permissions: Type.Array(label),
});
export const dashboardSummary = Type.Object({
  day: label, visits: nonnegative, waiting: nonnegative, appointments: nonnegative, completed: nonnegative,
  departments: Type.Array(Type.Object({ name: label, visits: nonnegative })),
});
export type DashboardSummary = Static<typeof dashboardSummary>;

export const patient = Type.Object({
  id, uhid: label, name: label, mobile: label, ageAtRegistration: nonnegative, sex: label,
});
export const search = Type.Object({ term: Type.String({ minLength: 2, maxLength: 80 }) }, options);
export const searchResults = Type.Object({ items: Type.Array(patient), hasMore: Type.Boolean() });
export const registration = Type.Object({
  firstName: textEntry(80, 1), lastName: textEntry(80),
  mobile: Type.String({ minLength: 10, maxLength: 20 }), age: Type.Integer({ minimum: 0, maximum: 130 }),
  birthDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
  sex: strings('Female', 'Male', 'Other'),
  address: textEntry(240),
  category: strings('General', 'Senior citizen', 'Staff', 'Corporate', 'BPL / Scheme'),
  bloodGroup: Type.Optional(strings('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  departmentId: code, consultantId: code,
  visitMode: strings('Walk-in', 'Appointment', 'Teleconsult', 'Emergency'),
}, options);
export const registrationResult = Type.Object({
  patient, encounterId: id, visitId: id,
  token: Type.Object({ id, code: label, day: label, status: Type.Literal('Waiting'), issuedAt: label }),
  consultant: Type.Object({ id: label, name: label }),
});
export const registrationKey = Type.Object({ 'idempotency-key': id });
export const patientId = Type.Object({ id }, options);
export const queueFilter = Type.Object({ consultantId: Type.Optional(code) }, options);
export const queue = Type.Object({
  hasMore: Type.Boolean(),
  items: Type.Array(Type.Object({
    id, code: label, issuedAt: label, status: label, revision: nonnegative, visitMode: label,
    patientName: label, uhid: label, consultantId: label, consultantName: label,
    serviceDay: label, room: Type.Union([label, Type.Null()]), departmentName: label,
  })),
});
export const masters = Type.Object({
  departments: Type.Array(Type.Object({ id: label, name: label })),
  consultants: Type.Array(Type.Object({
    id: label, name: label, departmentId: label, designation: label,
    room: Type.Union([label, Type.Null()]), newVisitMinor: Type.Union([nonnegative, Type.Null()]),
  })),
  services: Type.Array(Type.Object({ id: label, code: label, name: label, standardMinor: nonnegative })),
});
export const masterAdmin = Type.Intersect([masters, Type.Object({
  roles: Type.Array(Type.Object({ name: label, assignedStaff: nonnegative })),
})]);
export type In = Static<typeof signIn>;
export type Search = Static<typeof search>;
export type PatientId = Static<typeof patientId>;
export type QueueFilter = Static<typeof queueFilter>;

export const scheduleQuery=Type.Object({
  day:Type.Optional(Type.String({pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'})),
},options);
export const appointment=Type.Object({
  id,patientId:id,patientName:label,uhid:label,consultantId:label,consultantName:label,day:label,slotId:id,time:label,
  status:strings('Booked','Cancelled','Checked-in'),
});
export const scheduleResult=Type.Object({
  today:label,lastDay:label,day:label,
  consultants:Type.Array(Type.Object({
    id:label,name:label,departmentId:label,availability:label,
    slots:Type.Array(Type.Object({id,time:label,booked:Type.Boolean()})),
  })),
  appointments:Type.Array(appointment),
});
export const booking=Type.Object({patientId:id,slotId:id},options);
export const bookingResult=Type.Object({appointment,replayed:Type.Boolean()});
export const checkInResult=Type.Object({
  appointment,encounterId:id,visitId:id,tokenId:id,code:label,replayed:Type.Boolean(),
});
export const queueCommand=Type.Object({
  consultantId:code,tokenId:id,revision:nonnegative,action:strings('Call','Call next','Skip','Done'),
},options);
export const queueCommandResult=Type.Object({id,code:label,status:label,revision:nonnegative});
export type ScheduleQuery=Static<typeof scheduleQuery>;
export type Booking=Static<typeof booking>;
export type QueueCommand=Static<typeof queueCommand>;

const centerFields = {
  code: textEntry(32,1), name: textEntry(120,1),
  type: strings(...centerTypes), location: textEntry(160),
};
export const centerCreate = Type.Object({...centerFields, active:Type.Boolean()}, options);
export const centerEdit = Type.Object({...centerFields, active:Type.Optional(Type.Boolean()), revision:nonnegative}, options);
export const centerActive = Type.Object({active:Type.Boolean(), revision:nonnegative}, options);
export const centerSearch = Type.Object({
  q:Type.Optional(textEntry(120)), after:Type.Optional(Type.String({pattern:'^[A-Z0-9][A-Z0-9_-]{0,31}$'})),
}, options);
export type CenterCreate = Static<typeof centerCreate>;
export type CenterEdit = Static<typeof centerEdit>;
export type CenterActive = Static<typeof centerActive>;
export type CenterSearch = Static<typeof centerSearch>;

const departmentFields = {
  code:textEntry(32,1), name:textEntry(120,1),
  type:Type.Optional(Type.Union([strings(...departmentTypes),Type.Null()])), scId:id, hod:textEntry(120),
};
export const departmentCreate=Type.Object({...departmentFields,active:Type.Boolean()},options);
export const departmentEdit=Type.Object({...departmentFields,active:Type.Optional(Type.Boolean()),revision:nonnegative},options);
export const departmentParams=Type.Object({id:Type.String({pattern:'^[A-Za-z0-9_-]{1,64}$'})},options);
export type DepartmentCreate=Static<typeof departmentCreate>;
export type DepartmentEdit=Static<typeof departmentEdit>;
export type DepartmentParams=Static<typeof departmentParams>;
