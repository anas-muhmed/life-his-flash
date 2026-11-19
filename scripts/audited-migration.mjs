import { parse } from 'libpg-query';
import { auditExemptions, hisTableInventory, inspectAudit, isAuditTarget } from './audit-policy.mjs';

export const auditDefaultsMigration='010_audit_defaults.sql';

function requestedExemptions(sql) {
  const exemptions=new Map();
  // Policy declarations are permitted only in the file's opening line comments.
  for(const line of sql.split(/\r?\n/)) {
    if(!line.trim()) continue;
    if(!line.trimStart().startsWith('--')) break;
    if(!/^\s*--\s*audit-exempt\b/i.test(line)) continue;
    const match=line.match(/^\s*-- audit-exempt: (his\.[a-z][a-z0-9_]{0,60}) \| ([A-Za-z0-9][A-Za-z0-9_.-]*) \| (.+)$/);
    if(!match || !match[3].trim() || exemptions.has(match[1])) {
      throw new Error('Use one opening audit exemption per table: -- audit-exempt: his.table | approval-reference | reason');
    }
    const [,name,approval_reference,reason]=match;
    exemptions.set(name,{approval_reference,reason:reason.trim()});
  }
  return exemptions;
}

export async function applyAuditedMigration(client,filename,sql) {
  const requested=requestedExemptions(sql);
  const registered=await auditExemptions(client);
  const {stmts}=await parse(sql);
  if(stmts.some(({stmt})=>stmt.TransactionStmt || stmt.VariableSetStmt?.name==='standard_conforming_strings' ||
    stmt.VariableSetStmt?.name==='backslash_quote' || stmt.VariableSetStmt?.kind==='VAR_RESET_ALL')) {
    throw new Error('Leave transaction control and SQL parsing settings to the migration runner.');
  }
  // PostgreSQL reports byte offsets, including when names or comments use UTF-8.
  await client.query("SET LOCAL standard_conforming_strings=on; SET LOCAL search_path=his,public");
  const bytes=Buffer.from(sql);
  let inventory=await hisTableInventory(client);
  for(const [index,{stmt,stmt_location=0,stmt_len=0}] of stmts.entries()) {
    const end=stmt_len?stmt_location+stmt_len:stmts[index+1]?.stmt_location??bytes.length;
    await client.query(bytes.subarray(stmt_location,end).toString());
    const next=await hisTableInventory(client);
    const existing=new Set(inventory.map(table=>table.id));
    const added=next.filter(table=>!existing.has(table.id));
    for(const {name} of added) {
      const relation=stmt.CreateStmt?.relation;
      if(added.length!==1 || !isAuditTarget(name) ||
        (!relation || (relation.schemaname && relation.schemaname!=='his')) || name!=='his.'+relation.relname) {
        throw new Error('Create '+name+' using a standalone CREATE TABLE his.name. The runner creates its history before later statements.');
      }
      if(registered.has(name)) throw new Error('Existing audit exemption for '+name+' needs review before recreating the table.');
      const exemption=requested.get(name);
      if(exemption) {
        await client.query(`INSERT INTO public.his_audit_exemptions
          (table_name,migration_filename,approval_reference,reason) VALUES($1,$2,$3,$4)`,
        [name,filename,exemption.approval_reference,exemption.reason]);
        registered.set(name,exemption);
        requested.delete(name);
      }
      await inspectAudit(client,name,{apply:true,exemption});
    }
    inventory=added.length?await hisTableInventory(client):next;
  }
  if(requested.size) throw new Error('Audit exemption must name a new table in this migration: '+[...requested.keys()].join(', '));
  const targets=inventory.map(table=>table.name).filter(isAuditTarget);
  for(const name of registered.keys()) {
    if(!targets.includes(name)) throw new Error('Audit exemption refers to a missing or reserved table: '+name);
  }
  for(const name of targets) {
    const result=await inspectAudit(client,name,{exemption:registered.get(name)});
    if(result.status==='missing') throw new Error('Incomplete audit setup for '+name+': '+result.objects.join(', '));
  }
}
