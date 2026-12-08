import { Type, type Static } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Database, Queryable } from './db.js';
import { DomainError, type Staff } from './domain.js';
import { serviceCataloguePermissions as permissions } from './features.js';

const exact={additionalProperties:false};
const uuid=Type.String({format:'uuid'});
const recordId=Type.String({pattern:'^[A-Za-z0-9_-]{1,64}$'});
const category=Type.Union([
  Type.Literal('consultation'),Type.Literal('lab'),Type.Literal('surgery'),
  Type.Literal('radiology'),Type.Literal('general'),Type.Literal('package'),
]);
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
};
const create=Type.Object(fields,exact);
const edit=Type.Object({...fields,revision},exact);
const status=Type.Object({active:Type.Boolean(),revision},exact);
const params=Type.Object({id:recordId},exact);
const filters=Type.Object({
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

async function save(db:Database,facility:string,input:Fields|Static<typeof status>,id?:string,expected?:number) {
  try {
    return await db.transaction(async tx=>{
      const [current]=id?await tx.query<References & {revision:number;active:boolean;code:string}>(`
        SELECT revision,active,code, department_id AS "departmentId", service_center_id AS "centerId",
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
      await validateReferences(tx,facility,input,current);
      const values=[facility,id??null,code,name,input.classification,input.departmentId,input.centerId,input.groupId,
        input.standardMinor,input.insuranceMinor,input.gstPercent,input.active,
        JSON.stringify(Object.fromEntries(Object.entries(input).filter(([key])=>
          ['serviceCategory','applicableGender','cptCode','sortOrder','autoProcessable','sendToPatient','isExternal'].includes(key))))];
      return (await tx.query(id?`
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
        RETURNING id,revision`,values))[0];
    });
  } catch(error) {
    const {constraint}=error as {constraint?:string};
    if(constraint==='services_facility_id_code_key') throw catalogueError(409,'DUPLICATE_SERVICE_CODE','This service code is already used in the facility.');
    if(constraint==='service_center_active_dependency') throw catalogueError(409,'SERVICE_CENTER_UNAVAILABLE','Choose an active service center in this facility.');
    throw error;
  }
}

export function registerServiceCatalogue(app:FastifyInstance,db:Database,
    staff:(request:FastifyRequest,permission:string)=>Promise<Staff>) {
  const path='/api/v1/admin/services';
  app.get<{Querystring:Static<typeof filters>}>(path,{schema:{querystring:filters}},async request=>{
    const {facilityId}=await staff(request,permissions.view);
    const {q,classification,departmentId,active}=request.query;
    const page=Number(request.query.page??1);
    const pageSize=50;
    const [result]=await db.query(`
      WITH filtered AS (
        SELECT s.id,s.code,s.name,s.classification,s.active,s.revision,s.standard_minor AS "standardMinor",
          s.insurance_minor AS "insuranceMinor",s.gst_percent AS "gstPercent",s.department_id AS "departmentId",
          s.service_center_id AS "centerId",s.service_group_id AS "groupId",
          s.service_category AS "serviceCategory",s.applicable_gender AS "applicableGender",s.cpt_code AS "cptCode",
          s.sort_order AS "sortOrder",s.auto_processable AS "autoProcessable",s.send_to_patient AS "sendToPatient",s.is_external AS "isExternal",
          d.name AS "departmentName",c.name AS "centerName",g.name AS "groupName"
        FROM his.services s
        LEFT JOIN his.departments d ON (d.facility_id,d.id)=(s.facility_id,s.department_id)
        LEFT JOIN his.service_centers c ON (c.facility_id,c.id)=(s.facility_id,s.service_center_id)
        LEFT JOIN his.administration_groups g ON (g.facility_id,g.id)=(s.facility_id,s.service_group_id)
        WHERE s.facility_id=$1 AND ($2='' OR strpos(lower(concat_ws(' ',s.code,s.name,d.name,c.name,g.name)),lower($2))>0)
          AND ($3::text IS NULL OR s.classification=$3) AND ($4::text IS NULL OR s.department_id=$4)
          AND ($5::boolean IS NULL OR s.active=$5)
      )
      SELECT ARRAY(SELECT row_to_json(p) FROM (SELECT * FROM filtered ORDER BY code,id LIMIT $6 OFFSET $7) p) AS items,
        (SELECT count(*)::int FROM filtered) AS total,
        (SELECT count(*)::int FROM his.services WHERE facility_id=$1 AND active) AS active,
        (SELECT count(*)::int FROM his.services WHERE facility_id=$1 AND NOT active) AS inactive`,
      [facilityId,q?.trim()??'',classification??null,departmentId??null,active??null,pageSize,(page-1)*pageSize]);
    return {...result,page,pageSize};
  });
  app.get(path+'/options',async request=>{
    const {facilityId}=await staff(request,permissions.view);
    const [departments,centers,groups]=await Promise.all([
      db.query('SELECT id,name,active,service_center_id AS "centerId" FROM his.departments WHERE facility_id=$1 ORDER BY name,id',[facilityId]),
      db.query('SELECT id,name,code,active FROM his.service_centers WHERE facility_id=$1 ORDER BY name,id',[facilityId]),
      db.query(`WITH RECURSIVE tree AS (
        SELECT id,active,name AS path FROM his.administration_groups WHERE facility_id=$1 AND group_type='Service Group' AND parent_id IS NULL
        UNION ALL
        SELECT g.id,g.active,t.path||' › '||g.name FROM his.administration_groups g JOIN tree t ON g.parent_id=t.id
          WHERE g.facility_id=$1 AND g.group_type='Service Group'
      ) SELECT id,active,path AS name FROM tree ORDER BY path,id`,[facilityId]),
    ]);
    return {departments,centers,groups};
  });
  app.post<{Body:Fields}>(path,{schema:{body:create}},async (request,reply)=>{
    const {facilityId}=await staff(request,permissions.write);
    return reply.code(201).send(await save(db,facilityId,request.body));
  });
  app.post<{Params:Static<typeof params>;Body:Static<typeof edit>}>(path+'/:id/edit',{schema:{params,body:edit}},async request=>{
    const {facilityId}=await staff(request,permissions.write);
    return save(db,facilityId,request.body,request.params.id,request.body.revision);
  });
  app.post<{Params:Static<typeof params>;Body:Static<typeof status>}>(path+'/:id/status',{schema:{params,body:status}},async request=>{
    const {facilityId}=await staff(request,permissions.write);
    return save(db,facilityId,request.body,request.params.id,request.body.revision);
  });
}
