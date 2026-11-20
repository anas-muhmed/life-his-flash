const legacyEvents=new Set(['his.audit_events','his.appointment_events','his.op_queue_events']);
export const isAuditTarget=name=>!name.startsWith('his.z_') && !legacyEvents.has(name);
export const auditPasses=result=>['ok','provisioned','exempt'].includes(result.status);

export async function hisTableInventory(client) {
  const {rows}=await client.query(`
    SELECT c.oid::text AS id, format('%I.%I',n.nspname,c.relname) AS name
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='his' AND c.relkind IN ('r','p','f')
    ORDER BY c.relname`);
  return rows;
}

export async function auditExemptions(client) {
  const {rows:[{installed}]}=await client.query("SELECT to_regclass('public.his_audit_exemptions') IS NOT NULL AS installed");
  if(!installed) return new Map();
  const {rows}=await client.query('SELECT table_name,approval_reference,reason FROM public.his_audit_exemptions');
  return new Map(rows.map(row=>[row.table_name,row]));
}

export async function inspectAudit(client,name,{apply=false,exemption}={}) {
  const method=exemption?'audit_exempt_provision':'audit_provision';
  const {rows:[{missing}]}=await client.query(`SELECT his.${method}($1::regclass,$2) AS missing`,[name,apply]);
  if(exemption && (apply || !missing.length)) {
    return {table:name,status:'exempt',objects:[exemption.approval_reference,exemption.reason]};
  }
  const status=missing.length?(apply?'provisioned':'missing'):'ok';
  return {table:name,status,objects:missing};
}
