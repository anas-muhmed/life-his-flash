import { Type, type Static } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Database, Queryable } from './db.js';
import { DomainError, type Staff } from './domain.js';
import { serviceCataloguePermissions as permissions } from './features.js';

const exact={additionalProperties:false};
const recordId=Type.String({pattern:'^[A-Za-z0-9_-]{1,64}$'});
const revision=Type.Integer({minimum:0,maximum:2147483647});
export const serviceClassification=Type.Union([
  Type.Literal('consultation'),Type.Literal('lab'),Type.Literal('surgery'),
  Type.Literal('radiology'),Type.Literal('general'),Type.Literal('package'),
]);
export const serviceFacilityQuery=Type.Object({facilityId:Type.Optional(recordId)},exact);
const idParams=Type.Object({logicalId:Type.String({format:'uuid'})},exact);
const link=Type.Object({facilityId:recordId,serviceId:recordId,revision},exact);
const sharedFields={name:Type.String({minLength:1,maxLength:120}),classification:serviceClassification};
const create=Type.Object({...sharedFields,links:Type.Array(link,{minItems:1,maxItems:100})},exact);
const edit=Type.Object({...sharedFields,revision,links:Type.Optional(Type.Array(link,{maxItems:100}))},exact);

interface Grant { identityId:string; facilityId:string; name:string; canEdit:boolean }
interface Identity { id:string; name:string; classification:string; revision:number }
const denied=()=>new DomainError(403,'SERVICE_FACILITY_DENIED','Service access is not granted for this facility.');
const missing=()=>new DomainError(404,'SERVICE_IDENTITY_NOT_FOUND','Shared service identity was not found.');

export function serviceGrants(db:Queryable,actor:Staff) {
  return db.query<Grant>(`
    SELECT i.id AS "identityId",g.facility_id AS "facilityId",f.name,g.can_edit AS "canEdit"
    FROM his.service_facility_grants g
    JOIN his.staff_identities i ON i.id=g.identity_id
    JOIN his.facilities f ON f.id=g.facility_id
    WHERE i.facility_id=$1 AND i.employee_id=$2
    ORDER BY f.name,f.id`,[actor.facilityId,actor.id]);
}

// Employee IDs can repeat across facilities. Explicitly scoped writes record the
// tenant-unique staff identity while retaining the verified request audit context.
async function useIdentityForAudit(tx:Queryable,identityId:string) {
  await tx.query(`SELECT set_config('his.verified_actor',
    jsonb_set(current_setting('his.verified_actor')::jsonb,'{id}',to_jsonb($1::text))::text,true)`,[identityId]);
}

export async function serviceFacility(db:Queryable,actor:Staff,target?:string,write=false) {
  if(target===undefined) return actor.facilityId;
  const grant=(await serviceGrants(db,actor)).find(item=>item.facilityId===target);
  if(!grant || (write&&!grant.canEdit)) throw denied();
  if(write) await useIdentityForAudit(db,grant.identityId);
  return target;
}

async function saveIdentity(tx:Queryable,actor:Staff,input:Static<typeof create>|Static<typeof edit>,logicalId?:string) {
  const name=input.name.trim();
  if(!name || /[\x00-\x1f\x7f]/.test(name)) throw new DomainError(400,'INVALID_SHARED_SERVICE','Enter a valid service name.');
  const links=input.links??[];
  const facilities=new Set(links.map(item=>item.facilityId));
  if(facilities.size!==links.length) throw new DomainError(409,'DUPLICATE_SERVICE_FACILITY','Link one service per facility.');

  const [current]=logicalId?await tx.query<Identity>(`
    SELECT id,name,classification,revision FROM his.service_identities WHERE id=$1 FOR UPDATE`,[logicalId]):[];
  if(logicalId&&!current) throw missing();
  const affected=logicalId?await tx.query<{facility_id:string}>(`
    SELECT facility_id FROM his.services WHERE logical_service_id=$1 ORDER BY facility_id`,[logicalId]):[];
  const editGrants=(await serviceGrants(tx,actor)).filter(grant=>grant.canEdit);
  const editable=new Set(editGrants.map(grant=>grant.facilityId));
  if(current&&!affected.some(item=>editable.has(item.facility_id))) throw missing();
  if([...facilities,...affected.map(item=>item.facility_id)].some(facility=>!editable.has(facility))) throw denied();
  if(current&&('revision' in input)&&current.revision!==input.revision) {
    throw new DomainError(409,'SERVICE_IDENTITY_CHANGED','Shared service changed. Refresh and try again.');
  }
  if(affected.some(item=>facilities.has(item.facility_id))) {
    throw new DomainError(409,'DUPLICATE_SERVICE_FACILITY','A service is already linked for this facility.');
  }

  await useIdentityForAudit(tx,editGrants[0].identityId);
  const [identity]=current?await tx.query<Identity>(`
    UPDATE his.service_identities SET name=$2,classification=$3,revision=revision+1
    WHERE id=$1 RETURNING id,name,classification,revision`,[current.id,name,input.classification]):
    await tx.query<Identity>(`
    INSERT INTO his.service_identities(name,classification) VALUES($1,$2)
    RETURNING id,name,classification,revision`,[name,input.classification]);
  if(current&&(current.name!==name||current.classification!==input.classification)) {
    await tx.query(`UPDATE his.services SET name=$2,classification=$3,revision=revision+1
      WHERE logical_service_id=$1`,[identity.id,name,input.classification]);
  }
  for(const item of [...links].sort((first,second)=>first.facilityId.localeCompare(second.facilityId))) {
    const [linked]=await tx.query(`
      UPDATE his.services SET logical_service_id=$3,revision=revision+1
      WHERE facility_id=$1 AND id=$2 AND revision=$4 AND logical_service_id IS NULL
        AND name=$5 AND classification=$6 RETURNING id`,
    [item.facilityId,item.serviceId,identity.id,item.revision,name,input.classification]);
    if(!linked) throw new DomainError(409,'SERVICE_LINK_CONFLICT',
      'The local service must exist, be unlinked, and match the supplied revision, name and classification.');
  }
  return identity;
}

export function registerServiceIdentities(app:FastifyInstance,db:Database,
  staff:(request:FastifyRequest,permission:string)=>Promise<Staff>,path:string) {
  const sharedPath=path+'/identities';
  app.get(path+'/facilities',async request=>{
    const actor=await staff(request,permissions.view);
    const items=await serviceGrants(db,actor);
    const canWrite=actor.permissions.includes(permissions.write);
    return {homeFacilityId:actor.facilityId,homeFacilityName:actor.facilityName,items:items.map(({facilityId,name,canEdit})=>({facilityId,name,canEdit:canEdit&&canWrite})),
      canEditShared:canWrite&&actor.permissions.includes(permissions.sharedWrite)};
  });

  app.get<{Params:Static<typeof idParams>}>(sharedPath+'/:logicalId',{schema:{params:idParams}},async request=>{
    const actor=await staff(request,permissions.view);
    const grants=await serviceGrants(db,actor);
    const allowed=grants.map(item=>item.facilityId);
    const editable=actor.permissions.includes(permissions.sharedWrite)&&actor.permissions.includes(permissions.write)
      ?grants.filter(item=>item.canEdit).map(item=>item.facilityId):[];
    const [identity]=await db.query(`
      SELECT i.id,i.name,i.classification,i.revision,
        NOT EXISTS(SELECT 1 FROM his.services s WHERE s.logical_service_id=i.id
          AND NOT(s.facility_id=ANY($3::text[]))) AS "canEditShared",
        ARRAY(SELECT json_build_object('facilityId',s.facility_id,'serviceId',s.id,'revision',s.revision)
          FROM his.services s WHERE s.logical_service_id=i.id AND s.facility_id=ANY($2::text[])
          ORDER BY s.facility_id) AS links
      FROM his.service_identities i WHERE i.id=$1 AND EXISTS(
        SELECT 1 FROM his.services s WHERE s.logical_service_id=i.id AND s.facility_id=ANY($2::text[]))`,
    [request.params.logicalId,allowed,editable]);
    if(!identity) throw missing();
    return identity;
  });

  async function write(request:FastifyRequest,input:Static<typeof create>|Static<typeof edit>,logicalId?:string) {
    const actor=await staff(request,permissions.sharedWrite);
    if(!actor.permissions.includes(permissions.write)) throw denied();
    try {
      return await db.transaction(tx=>saveIdentity(tx,actor,input,logicalId));
    } catch(error) {
      if((error as {constraint?:string}).constraint==='services_logical_facility_unique') {
        throw new DomainError(409,'DUPLICATE_SERVICE_FACILITY','A service is already linked for this facility.');
      }
      throw error;
    }
  }

  app.post<{Body:Static<typeof create>}>(sharedPath,{schema:{body:create}},async (request,reply)=>
    reply.code(201).send(await write(request,request.body)));
  app.post<{Params:Static<typeof idParams>;Body:Static<typeof edit>}>(sharedPath+'/:logicalId/edit',
    {schema:{params:idParams,body:edit}},request=>write(request,request.body,request.params.logicalId));
}
