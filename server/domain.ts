export const permissions = {
  dashboardView: 'dashboard.view',
  registrationView: 'op.registration.view',
  registrationCreate: 'op.registration.create',
  patientSearch: 'patient.search',
  queueView: 'op.queue.view',
  queueManage: 'op.queue.manage',
  appointmentView: 'op.appointments.view',
  appointmentBook: 'op.appointments.book',
  appointmentCancel: 'op.appointments.cancel',
  appointmentCheckIn: 'op.appointments.check-in',
  centerView: 'admin.service-centers.view',
  departmentView: 'admin.departments.view',
  departmentWrite: 'admin.departments.write',
  centerWrite: 'admin.service-centers.write',
  mastersView: 'admin.masters.view',
} as const;

export type Permission = typeof permissions[keyof typeof permissions];

export interface Staff {
  tenantId?: string;
  id: string;
  displayName: string;
  facilityId: string;
  facilityName: string;
  hospitalName: string;
  timeZone: string;
  permissions: string[];
}

export interface Registration {
  firstName: string;
  lastName: string;
  mobile: string;
  age: number;
  birthDate?: string;
  sex: 'Female' | 'Male' | 'Other';
  address: string;
  category: 'General' | 'Senior citizen' | 'Staff' | 'Corporate' | 'BPL / Scheme';
  bloodGroup?: string;
  departmentId: string;
  consultantId: string;
  visitMode: 'Walk-in' | 'Appointment' | 'Teleconsult' | 'Emergency';
}

export interface PatientSummary {
  id: string;
  uhid: string;
  name: string;
  mobile: string;
  ageAtRegistration: number;
  sex: string;
}

export interface RegistrationResult {
  patient: PatientSummary;
  encounterId: string;
  visitId: string;
  token: { id: string; code: string; day: string; status: 'Waiting'; issuedAt: string };
  consultant: { id: string; name: string };
}

export class DomainError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}
