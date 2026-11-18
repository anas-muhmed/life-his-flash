export const centerAreas = [
  'Front Office & Reception','Billing Counter / Cashier','Outpatient Department (OPD)',
  'Nursing Ward / Inpatient Unit','Emergency / Casualty','Laboratory & Diagnostics',
  'Radiology / Imaging','Pharmacy Counter','Administration & Support',
] as const;
export const centerTypes = ['Billing counter','Diagnostic','Clinical','Pharmacy',...centerAreas] as const;
export const departmentTypes = ['Clinical','Diagnostic','Non-clinical','Non-Clinical'] as const;

export function validMasterCode(code:string, previous?:string) {
  return code===previous || (code.length>=3 && code.length<=16 && /^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(code));
}
