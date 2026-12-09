import { Type, type Static } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Database, Queryable } from './db.js';
import { DomainError, type Staff } from './domain.js';
import { AdministrationConfiguration } from './services/admin-configuration.js';
import { insertTariffRevisions, tariffRevisionSchema } from './tariff-routes.js';
import { serviceClassification as category, registerServiceIdentities, serviceFacilityQuery, serviceFacility, serviceGrants } from './service-identity-routes.js';
import { serviceCataloguePermissions as permissions } from './features.js';

const exact={additionalProperties:false};
const uuid=Type.String({format:'uuid'});
const recordId=Type.String({pattern:'^[A-Za-z0-9_-]{1,64}$'});
const amount=Type.Integer({minimum:0,maximum:2147483647});
const revision=Type.Integer({minimum:0,maximum:2147483647});
const fields={
  code:Type.String({minLength:1,maxLength:32}),name:Type.String({minLength:1,maxLength:120}),
  classification:category,departmentId:recordId,centerId:uuid,groupId:Type.Union([uuid,Type.Null()]),
  standardMinor:amount,insuranceMinor:Type.Union([amount,Type.Null()]),
  gstPercent:Type.Union([Type.Literal(0),Type.Literal(5),Type.Literal(12),Type.Literal(18)]),active:Type.Boolean(),
  serviceCategory:Type.Optional(Type.Union([Type.Literal('profile'),Type.Literal('single'),Type.Null()])),
  applicableGender:Type.Optional(Type.Union([Type.Literal('Female'),Type.Literal('Male'),Type.Literal('Other'),Type.Null()])),
  cptCode:Type.Optional(Type.Union([Type.String({maxLength:64,pattern:'^[^\\x00-\\x1f\\x7f]*$'}),Type.Null()])),
  sortOrder:Type.Optional(Type.Union([Type.Integer({minimum:0,maximum:2147483647}),Type.Null()])),
  autoProcessable:Type.Optional(Type.Union([Type.Boolean(),Type.Null()])),
  sendToPatient:Type.Optional(Type.Union([Type.Boolean(),Type.Null()])),
  isExternal:Type.Optional(Type.Union([Type.Boolean(),Type.Null()])),
  tariffs:Type.Optional(Type.Array(tariffRevisionSchema,{maxItems:100})),
  visitTypeIds:Type.Optional(Type.Array(recordId,{uniqueItems:true,maxItems:100})),
};
const create=Type.Object(fields,exact);
const edit=Type.Object({...fields,revision},exact);
const status=Type.Object({active:Type.Boolean(),revision},exact);
const params=Type.Object({id:recordId},exact);
const filters=Type.Object({
  ...serviceFacilityQuery.properties,
  id:Type.Optional(recordId),
  q:Type.Optional(Type.String({maxLength:120})),classification:Type.Optional(category),
  departmentId:Type.Optional(recordId),active:Type.Optional(Type.Union([Type.Literal('true'),Type.Literal('false')])),
  page:Type.Optional(Type.String({pattern:'^(?:[1-9][0-9]{0,4}|100000)$'})),
},exact);
type Fields=Static<typeof create>;
type References={departmentId:string|null;centerId:string|null;groupId:string|null};

function catalogueError(status:number,code:string,message:string) {
  return new DomainError(status,code,message);
}

async function validateReferences(tx:Queryable,facility:string,refs:References,current?:References) {
  const {departmentId,centerId,groupId}=refs;
  if(departmentId && !(await tx.query(
    'SELECT 1 FROM his.departments WHERE facility_id=$1 AND id=$2 AND active FOR SHARE',[facility,departmentId])).length) {
    throw catalogueError(409,'SERVICE_DEPARTMENT_UNAVAILABLE','Choose an active department in this facility.');
  }
  if(centerId && !(await tx.query(
    'SELECT 1 FROM his.service_centers WHERE facility_id=$1 AND id=$2 AND active FOR SHARE',[facility,centerId])).length) {
    throw catalogueError(409,'SERVICE_CENTER_UNAVAILABLE','Choose an active service center in this facility.');
  }
  if(groupId && groupId!==current?.groupId && !(await tx.query(
    "SELECT 1 FROM his.administration_groups WHERE facility_id=$1 AND id=$2 AND group_type='Service Group' AND active FOR SHARE",
    [facility,groupId])).length) {
    throw catalogueError(409,'SERVICE_GROUP_UNAVAILABLE','Choose an active Service Group in this facility.');
  }
}

async function saveService(tx:Queryable,facility:string,input:Fields|Static<typeof status>,id?:string,expected?:number,sharedId?:string) {
  const [current]=id?await tx.query<References & {revision:number;active:boolean;code:string;name:string;classification:string|null;logicalId:string|null}>(`
    SELECT revision,active,code,name,classification,logical_service_id AS "logicalId", department_id AS "departmentId", service_center_id AS "centerId",
      service_group_id AS "groupId" FROM his.services WHERE facility_id=$1 AND id=$2 FOR UPDATE`,[facility,id]):[];
  if(id && !current) throw catalogueError(404,'SERVICE_NOT_FOUND','Service not found.');
  if(current && current.revision!==expected) throw catalogueError(409,'SERVICE_CHANGED','This service changed. Refresh and try again.');
  if(!('code' in input)) {
    if(!current) throw catalogueError(404,'SERVICE_NOT_FOUND','Service not found.');
    if(current.active===input.active) return {id,revision:current.revision};
    if(input.active) await validateReferences(tx,facility,current);
    return (await tx.query(`UPDATE his.services SET active=$3,revision=revision+1
      WHERE facility_id=$1 AND id=$2 RETURNING id,revision`,[facility,id,input.active]))[0];
  }
  const code=input.code===current?.code?input.code:input.code.trim().toUpperCase();
  const name=input.name.trim();
  if((code!==current?.code&&!/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(code)) || !name || /[\x00-\x1f\x7f]/.test(name)) {
    throw catalogueError(400,'INVALID_SERVICE','Enter a service name and a code using letters, numbers and hyphens.');
  }
  if(current?.logicalId && current.logicalId!==sharedId && (name!==current.name || input.classification!==current.classification)) {
    throw catalogueError(409,'SHARED_SERVICE_FIELDS','Edit the name and classification through the shared service identity.');
  }
  await validateReferences(tx,facility,input,current);
  const values=[facility,id??null,code,name,input.classification,input.departmentId,input.centerId,input.groupId,
    input.standardMinor,input.insuranceMinor,input.gstPercent,input.active,
    JSON.stringify(Object.fromEntries(Object.entries(input).filter(([key])=>
      ['serviceCategory','applicableGender','cptCode','sortOrder','autoProcessable','sendToPatient','isExternal'].includes(key))))];
  const [saved]=await tx.query<{id:string;revision:number}>(id?`
    UPDATE his.services SET code=$3,name=$4,classification=$5,department_id=$6,service_center_id=$7,
      service_group_id=$8,standard_minor=$9,insurance_minor=$10,gst_percent=$11,active=$12,
      service_category=CASE WHEN $13::jsonb ? 'serviceCategory' THEN $13::jsonb->>'serviceCategory' ELSE service_category END,
      applicable_gender=CASE WHEN $13::jsonb ? 'applicableGender' THEN $13::jsonb->>'applicableGender' ELSE applicable_gender END,
      cpt_code=CASE WHEN $13::jsonb ? 'cptCode' THEN $13::jsonb->>'cptCode' ELSE cpt_code END,
      sort_order=CASE WHEN $13::jsonb ? 'sortOrder' THEN ($13::jsonb->>'sortOrder')::int ELSE sort_order END,
      auto_processable=CASE WHEN $13::jsonb ? 'autoProcessable' THEN ($13::jsonb->>'autoProcessable')::boolean ELSE auto_processable END,
      send_to_patient=CASE WHEN $13::jsonb ? 'sendToPatient' THEN ($13::jsonb->>'sendToPatient')::boolean ELSE send_to_patient END,
      is_external=CASE WHEN $13::jsonb ? 'isExternal' THEN ($13::jsonb->>'isExternal')::boolean ELSE is_external END,revision=revision+1
    WHERE facility_id=$1 AND id=$2 RETURNING id,revision`:`
    INSERT INTO his.services(facility_id,id,code,name,classification,department_id,service_center_id,service_group_id,
      standard_minor,insurance_minor,gst_percent,active,service_category,applicable_gender,cpt_code,sort_order,auto_processable,send_to_patient,is_external)
    VALUES($1,coalesce($2,'S'||upper(replace(gen_random_uuid()::text,'-',''))),$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb->>'serviceCategory',$13::jsonb->>'applicableGender',$13::jsonb->>'cptCode',($13::jsonb->>'sortOrder')::int,($13::jsonb->>'autoProcessable')::boolean,($13::jsonb->>'sendToPatient')::boolean,($13::jsonb->>'isExternal')::boolean)
    RETURNING id,revision`,values);
  if(input.visitTypeIds!==undefined) {
    const visits=await tx.query<{id:string;builtin:boolean;active:boolean}>(`SELECT id,true AS builtin,true AS active FROM his.visit_types
      UNION ALL SELECT id,false AS builtin,active FROM his.hospital_visit_types WHERE facility_id=$1 AND builtin_id IS NULL`,[facility]);
    const previous=await tx.query<{visit_id:string}>('SELECT visit_id FROM his.service_visit_types WHERE facility_id=$1 AND service_id=$2',[facility,saved.id]);
    const prior=new Set(previous.map(item=>item.visit_id));
    for(const visitId of input.visitTypeIds) {
      const visit=visits.find(item=>item.id===visitId);
      if(!visit || (!visit.active && !prior.has(visitId))) throw catalogueError(409,'VISIT_TYPE_UNAVAILABLE','Choose an available visit type.');
    }
    await tx.query('DELETE FROM his.service_visit_types WHERE facility_id=$1 AND service_id=$2 AND NOT (visit_id=ANY($3::text[]))',[facility,saved.id,input.visitTypeIds]);
    for(const visitId of input.visitTypeIds) if(!prior.has(visitId)) {
      const visit=visits.find(item=>item.id===visitId)!;
      await tx.query(`INSERT INTO his.service_visit_types(facility_id,service_id,visit_id,builtin_id,custom_id)
        VALUES($1,$2,$3,$4,$5)`,[facility,saved.id,visitId,visit.builtin?visitId:null,visit.builtin?null:visitId]);
    }
  }
  if(sharedId && current?.logicalId!==sharedId) {
    await tx.query('UPDATE his.services SET logical_service_id=$3 WHERE facility_id=$1 AND id=$2',[facility,saved.id,sharedId]);
  }
  if(input.tariffs?.length) await insertTariffRevisions(tx,facility,saved.id,input.tariffs);
  return saved;
}

function serviceSaveError(error:unknown) {
  const {constraint,code}=error as {constraint?:string;code?:string};
  if(constraint==='services_facility_id_code_key') return catalogueError(409,'DUPLICATE_SERVICE_CODE','This service code is already used in the facility.');
  if(constraint==='services_logical_facility_unique') return catalogueError(409,'DUPLICATE_SERVICE_FACILITY','This service is already configured for the facility.');
  if(constraint==='service_center_active_dependency') return catalogueError(409,'SERVICE_CENTER_UNAVAILABLE','Choose an active service center in this facility.');
  if(code==='23505') return catalogueError(409,'TARIFF_DATE_CONFLICT','A revision already exists for this effective date.');
  return error;
}

async function save(db:Database,actor:Staff,target:string|undefined,input:Fields|Static<typeof status>,id?:string,expected?:number) {
  try {
    return await db.transaction(async tx=>saveService(tx,await serviceFacility(tx,actor,target,true),input,id,expected));
  } catch(error) {
    throw serviceSaveError(error);
  }
}

const workspaceInput=Type.Object({
  logicalId:Type.Optional(uuid),revision:Type.Optional(revision),
  name:fields.name,classification:category,
  branches:Type.Array(Type.Object({facilityId:recordId,id:Type.Optional(recordId),revision:Type.Optional(revision),
    configuration:Type.Omit(create,['name','classification'])},exact),{minItems:1,maxItems:25}),
},exact);
type WorkspaceInput=Static<typeof workspaceInput>;

async function saveWorkspace(tx:Queryable,actor:Staff,input:WorkspaceInput) {
  const name=input.name.trim();
  if(!name || /[\x00-\x1f\x7f]/.test(name)) throw catalogueError(400,'INVALID_SERVICE','Enter a valid service name.');
  const branches=[...input.branches].sort((a,b)=>a.facilityId.localeCompare(b.facilityId));
  const targets=new Set(branches.map(branch=>branch.facilityId));
  if(targets.size!==branches.length) throw catalogueError(409,'DUPLICATE_SERVICE_FACILITY','Configure each facility once.');
  const editable=new Map((await serviceGrants(tx,actor)).filter(item=>item.canEdit).map(item=>[item.facilityId,item.name]));
  for(const branch of branches) {
    if(branch.facilityId!==actor.facilityId||!input.logicalId||!branch.id||editable.has(branch.facilityId)) {
      await serviceFacility(tx,actor,branch.facilityId,true);
    }
  }
  const [identity]=input.logicalId?await tx.query<{id:string;name:string;classification:string;revision:number}>(
    'SELECT id,name,classification,revision FROM his.service_identities WHERE id=$1 FOR UPDATE',[input.logicalId]):[];
  const links=identity?await tx.query<{facility_id:string;id:string}>(
    'SELECT facility_id,id FROM his.services WHERE logical_service_id=$1 ORDER BY facility_id',[identity.id]):[];
  if(input.logicalId&&(!identity||!links.some(link=>editable.has(link.facility_id)||link.facility_id===actor.facilityId))) {
    throw catalogueError(404,'SERVICE_IDENTITY_NOT_FOUND','Shared service identity was not found.');
  }
  if(identity&&identity.revision!==input.revision) throw catalogueError(409,'SERVICE_IDENTITY_CHANGED','Shared service changed. Reopen it to review the latest values.');
  const byFacility=new Map(links.map(link=>[link.facility_id,link.id]));
  const changed=!!identity&&(identity.name!==name||identity.classification!==input.classification);
  const extending=branches.some(branch=>!byFacility.has(branch.facilityId));
  if(!identity||changed||extending) {
    if(!actor.permissions.includes(permissions.sharedWrite)||links.some(link=>!editable.has(link.facility_id))) {
      throw catalogueError(403,'SHARED_SERVICE_DENIED','Shared service changes require shared edit permission and edit access to all linked facilities.');
    }
  }

  // Promotion uses one explicitly selected local record. Further branches are new
  // rows. Linking other existing rows remains the explicit Phase 1 identity API.
  let logicalId=identity?.id;
  if(!logicalId) {
    if(branches.filter(branch=>branch.id).length>1) throw catalogueError(409,'SERVICE_LINK_CONFLICT','Select one existing service to extend.');
    const [created]=await tx.query<{id:string}>('INSERT INTO his.service_identities(name,classification) VALUES($1,$2) RETURNING id',[name,input.classification]);
    logicalId=created.id;
  }
  const result=[];
  for(const branch of branches) {
    try {
      if(identity&&byFacility.get(branch.facilityId)!==branch.id) {
        throw catalogueError(409,'SERVICE_LINK_CONFLICT','This facility’s service relationship changed. Reopen the service.');
      }
      if(!identity&&branch.id) {
        const [row]=await tx.query<{logical_service_id:string|null}>(
          'SELECT logical_service_id FROM his.services WHERE facility_id=$1 AND id=$2 FOR UPDATE',[branch.facilityId,branch.id]);
        if(!row||row.logical_service_id) throw catalogueError(409,'SERVICE_LINK_CONFLICT','Only an unlinked local service can be extended.');
      }
      const saved=await saveService(tx,branch.facilityId,{...branch.configuration,name,classification:input.classification},
        branch.id,branch.revision,logicalId);
      result.push({facilityId:branch.facilityId,...saved});
    } catch(error) {
      const problem=serviceSaveError(error);
      if(problem instanceof DomainError) throw catalogueError(problem.status,problem.code,`${editable.get(branch.facilityId)??actor.facilityName} · ${problem.message}`);
      throw problem;
    }
  }
  if(identity&&(changed||extending)) {
    await tx.query('UPDATE his.service_identities SET name=$2,classification=$3,revision=revision+1 WHERE id=$1',[logicalId,name,input.classification]);
    if(changed) await tx.query(`UPDATE his.services SET name=$2,classification=$3,revision=revision+1
      WHERE logical_service_id=$1 AND NOT(facility_id=ANY($4::text[]))`,[logicalId,name,input.classification,[...targets]]);
  }
  return {logicalId,branches:result};
}

export function registerServiceCatalogue(app:FastifyInstance,db:Database,
    staff:(request:FastifyRequest,permission:string)=>Promise<Staff>) {
  const path='/api/v1/admin/services';
  registerServiceIdentities(app,db,staff,path);
  app.post<{Body:WorkspaceInput}>(path+'/workspace',{bodyLimit:65536,schema:{body:workspaceInput}},async request=>{
    const actor=await staff(request,permissions.write);
    return db.transaction(tx=>saveWorkspace(tx,actor,request.body));
  });
  app.get<{Querystring:Static<typeof filters>}>(path,{schema:{querystring:filters}},async request=>{
    const facilityId=await serviceFacility(db,await staff(request,permissions.view),request.query.facilityId);
    const {q,classification,departmentId,active,id}=request.query;
    const page=Number(request.query.page??1);
    const pageSize=50;
    const [result]=await db.query(`
      WITH filtered AS (
        SELECT s.id,s.logical_service_id AS "logicalServiceId",s.code,s.name,s.classification,s.active,s.revision,s.standard_minor AS "standardMinor",
          s.insurance_minor AS "insuranceMinor",s.gst_percent AS "gstPercent",s.department_id AS "departmentId",
          s.service_center_id AS "centerId",s.service_group_id AS "groupId",
          ARRAY(SELECT sv.visit_id FROM his.service_visit_types sv WHERE (sv.facility_id,sv.service_id)=(s.facility_id,s.id) ORDER BY sv.visit_id) AS "visitTypeIds",
          s.service_category AS "serviceCategory",s.applicable_gender AS "applicableGender",s.cpt_code AS "cptCode",
          s.sort_order AS "sortOrder",s.auto_processable AS "autoProcessable",s.send_to_patient AS "sendToPatient",s.is_external AS "isExternal",
          d.name AS "departmentName",c.name AS "centerName",g.name AS "groupName"
        FROM his.services s
        LEFT JOIN his.departments d ON (d.facility_id,d.id)=(s.facility_id,s.department_id)
        LEFT JOIN his.service_centers c ON (c.facility_id,c.id)=(s.facility_id,s.service_center_id)
        LEFT JOIN his.administration_groups g ON (g.facility_id,g.id)=(s.facility_id,s.service_group_id)
        WHERE s.facility_id=$1 AND ($2='' OR strpos(lower(concat_ws(' ',s.code,s.name,d.name,c.name,g.name)),lower($2))>0)
          AND ($3::text IS NULL OR s.classification=$3) AND ($4::text IS NULL OR s.department_id=$4)
          AND ($5::boolean IS NULL OR s.active=$5) AND ($8::text IS NULL OR s.id=$8)
      )
      SELECT ARRAY(SELECT row_to_json(p) FROM (SELECT * FROM filtered ORDER BY code,id LIMIT $6 OFFSET $7) p) AS items,
        (SELECT count(*)::int FROM filtered) AS total,
        (SELECT count(*)::int FROM his.services WHERE facility_id=$1 AND active) AS active,
        (SELECT count(*)::int FROM his.services WHERE facility_id=$1 AND NOT active) AS inactive`,
      [facilityId,q?.trim()??'',classification??null,departmentId??null,active??null,pageSize,(page-1)*pageSize,id??null]);
    return {...result,page,pageSize};
  });
  app.get<{Querystring:Static<typeof serviceFacilityQuery>}>(path+'/options',{schema:{querystring:serviceFacilityQuery}},async request=>{
    const facilityId=await serviceFacility(db,await staff(request,permissions.view),request.query.facilityId);
    const [departments,centers,groups,visitTypes]=await Promise.all([
      db.query('SELECT id,name,active,service_center_id AS "centerId" FROM his.departments WHERE facility_id=$1 ORDER BY name,id',[facilityId]),
      db.query('SELECT id,name,code,active FROM his.service_centers WHERE facility_id=$1 ORDER BY name,id',[facilityId]),
      db.query(`WITH RECURSIVE tree AS (
        SELECT id,active,name AS path FROM his.administration_groups WHERE facility_id=$1 AND group_type='Service Group' AND parent_id IS NULL
        UNION ALL
        SELECT g.id,g.active,t.path||' › '||g.name FROM his.administration_groups g JOIN tree t ON g.parent_id=t.id
          WHERE g.facility_id=$1 AND g.group_type='Service Group'
      ) SELECT id,active,path AS name FROM tree ORDER BY path,id`,[facilityId]),
      new AdministrationConfiguration(db).visits(facilityId),
    ]);
    return {departments,centers,groups,visitTypes};
  });
  const groupInput=Type.Object({code:Type.String({minLength:1,maxLength:32,pattern:'^[A-Z0-9]+(-[A-Z0-9]+)*$'}),
    name:Type.String({minLength:1,maxLength:100}),sortOrder:Type.Integer({minimum:0,maximum:2147483647}),
    active:Type.Boolean(),revision:Type.Optional(revision)},exact);
  app.get<{Querystring:Static<typeof serviceFacilityQuery>}>(path+'/tariff-groups',{schema:{querystring:serviceFacilityQuery}},async request=>{
    const facilityId=await serviceFacility(db,await staff(request,permissions.view),request.query.facilityId);
    const items=await db.query(`SELECT g.id,g.code,g.name,g.sort_order AS "sortOrder",g.active,g.revision,c.name AS "comparisonName",
      coalesce(m.active,false) AS available FROM his.tariff_groups g
      LEFT JOIN his.tariff_group_comparisons c ON c.id=g.comparison_id
      LEFT JOIN his.facility_tariff_groups m ON (m.facility_id,m.tariff_group_id)=(g.facility_id,g.id)
      WHERE g.facility_id=$1 ORDER BY g.sort_order,g.code`,[facilityId]);
    return {items,facilityId};
  });
  app.post<{Body:Static<typeof groupInput>;Querystring:Static<typeof serviceFacilityQuery>}>(path+'/tariff-groups',{schema:{body:groupInput,querystring:serviceFacilityQuery}},async(request,reply)=>{
    const actor=await staff(request,permissions.write);
    const input=request.body;
    if(!input.name.trim()) throw catalogueError(400,'INVALID_TARIFF_GROUP','Enter a group name.');
    try {
      const result=await db.transaction(async tx=>{
        const facilityId=await serviceFacility(tx,actor,request.query.facilityId,true);
        return (await tx.query(`INSERT INTO his.tariff_groups(facility_id,code,name,sort_order,active)
        VALUES($1,$2,$3,$4,$5) RETURNING id,revision`,[facilityId,input.code,input.name.trim(),input.sortOrder,input.active]))[0];
      });
      return reply.code(201).send(result);
    } catch(error) {
      if((error as {code?:string}).code==='23505') throw catalogueError(409,'DUPLICATE_TARIFF_GROUP','This tariff group code already exists.');
      throw error;
    }
  });
  app.post<{Params:{id:string};Body:Static<typeof groupInput>;Querystring:Static<typeof serviceFacilityQuery>}>(path+'/tariff-groups/:id',{schema:{params:Type.Object({id:uuid},exact),body:groupInput,querystring:serviceFacilityQuery}},async request=>{
    const actor=await staff(request,permissions.write);const input=request.body;
    if(input.revision===undefined || !input.name.trim()) throw catalogueError(400,'INVALID_TARIFF_GROUP','Enter a name and revision.');
    try { return await db.transaction(async tx=>{
      const facilityId=await serviceFacility(tx,actor,request.query.facilityId,true);
      const [result]=await tx.query(`UPDATE his.tariff_groups SET code=$3,name=$4,sort_order=$5,active=$6,revision=revision+1
        WHERE facility_id=$1 AND id=$2::uuid AND revision=$7 RETURNING id,revision`,[facilityId,request.params.id,input.code,input.name.trim(),input.sortOrder,input.active,input.revision]);
      if(!result) throw catalogueError(409,'TARIFF_GROUP_CHANGED','Group not found or changed. Refresh and try again.');
      return result;
    }); } catch(error) {
      if((error as {code?:string}).code==='23505') throw catalogueError(409,'DUPLICATE_TARIFF_GROUP','This tariff group code already exists.');
      throw error;
    }
  });
  const availability=Type.Object({groupIds:Type.Array(uuid,{uniqueItems:true,maxItems:200})},exact);
  app.post<{Body:Static<typeof availability>;Querystring:Static<typeof serviceFacilityQuery>}>(path+'/tariff-groups/availability',{schema:{body:availability,querystring:serviceFacilityQuery}},async request=>{
    const actor=await staff(request,permissions.write);const ids=request.body.groupIds;
    return db.transaction(async tx=>{
      const facilityId=await serviceFacility(tx,actor,request.query.facilityId,true);
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))',['tariff-availability:'+facilityId]);
      const groups=await tx.query<{id:string;active:boolean}>('SELECT id,active FROM his.tariff_groups WHERE facility_id=$1 AND id=ANY($2::uuid[]) FOR SHARE',[facilityId,ids]);
      if(groups.length!==ids.length || groups.some(g=>!g.active)) throw catalogueError(409,'TARIFF_GROUP_UNAVAILABLE','Choose active tariff groups in your facility.');
      await tx.query(`UPDATE his.facility_tariff_groups SET active=false WHERE facility_id=$1 AND active AND NOT (tariff_group_id=ANY($2::uuid[]))`,[facilityId,ids]);
      await tx.query(`INSERT INTO his.facility_tariff_groups(facility_id,tariff_group_id,active)
        SELECT $1,id,true FROM his.tariff_groups WHERE facility_id=$1 AND id=ANY($2::uuid[])
        ON CONFLICT(facility_id,tariff_group_id) DO UPDATE SET active=true WHERE NOT his.facility_tariff_groups.active`,[facilityId,ids]);
      return {saved:true};
    });
  });
  app.post<{Body:Fields;Querystring:Static<typeof serviceFacilityQuery>}>(path,{schema:{body:create,querystring:serviceFacilityQuery}},async (request,reply)=>{
    const actor=await staff(request,permissions.write);
    return reply.code(201).send(await save(db,actor,request.query.facilityId,request.body));
  });
  app.post<{Params:Static<typeof params>;Body:Static<typeof edit>;Querystring:Static<typeof serviceFacilityQuery>}>(path+'/:id/edit',{schema:{params,body:edit,querystring:serviceFacilityQuery}},async request=>{
    const actor=await staff(request,permissions.write);
    return save(db,actor,request.query.facilityId,request.body,request.params.id,request.body.revision);
  });
  app.post<{Params:Static<typeof params>;Body:Static<typeof status>;Querystring:Static<typeof serviceFacilityQuery>}>(path+'/:id/status',{schema:{params,body:status,querystring:serviceFacilityQuery}},async request=>{
    const actor=await staff(request,permissions.write);
    return save(db,actor,request.query.facilityId,request.body,request.params.id,request.body.revision);
  });
}
