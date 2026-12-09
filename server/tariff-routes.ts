import { Type, type Static } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Database, Queryable } from './db.js';
import { DomainError, type Staff } from './domain.js';
import { serviceFacility, serviceFacilityQuery, serviceGrants } from './service-identity-routes.js';
import { serviceCataloguePermissions as permissions } from './features.js';

const exact={additionalProperties:false};
const id=Type.String({pattern:'^[A-Za-z0-9_-]{1,64}$'});
const uuid=Type.String({format:'uuid'});
const date=Type.String({pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'});
const params=Type.Object({id},exact);
export const tariffRevisionSchema=Type.Object({groupId:uuid,effectiveFrom:date,amountMinor:Type.Union([Type.Integer({minimum:0,maximum:2147483647}),Type.Null()]),active:Type.Boolean()},exact);
type TariffInput=Static<typeof tariffRevisionSchema>;
const query=Type.Object({...serviceFacilityQuery.properties,groupId:uuid,businessDate:date},exact);
const historyQuery=Type.Object({...serviceFacilityQuery.properties,groupId:uuid,businessDate:date,before:Type.Optional(date),scheduledAfter:Type.Optional(date),limit:Type.Optional(Type.String({pattern:'^([1-9]|[1-4][0-9]|50)$'}))},exact);
const error=(status:number,code:string,message:string)=>new DomainError(status,code,message);
function checkDate(value:string) {
  const parsed=new Date(value+'T00:00:00Z');
  if(value<'0001-01-01' || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10)!==value) throw error(400,'INVALID_DATE','Enter a valid calendar date.');
}

export async function insertTariffRevisions(tx:Queryable,facilityId:string,serviceId:string,entries:TariffInput[]) {
  for(const {groupId,effectiveFrom,amountMinor,active} of [...entries].sort((a,b)=>a.groupId.localeCompare(b.groupId)||a.effectiveFrom.localeCompare(b.effectiveFrom))) {
    checkDate(effectiveFrom);
    if(active !== (amountMinor!==null)) throw error(400,'INVALID_TARIFF','An active revision needs a price; an inactive revision has no price.');
    const [context]=await tx.query<{today:string;name:string}>(`SELECT (statement_timestamp() AT TIME ZONE f.time_zone)::date::text AS today,g.name
      FROM his.facilities f JOIN his.services s ON s.facility_id=f.id AND s.id=$2 AND s.active
      JOIN his.facility_tariff_groups m ON m.facility_id=f.id AND m.tariff_group_id=$3 AND m.active
      JOIN his.tariff_groups g ON (g.facility_id,g.id)=(m.facility_id,m.tariff_group_id) AND g.active
      WHERE f.id=$1 FOR SHARE OF s,m,g`,[facilityId,serviceId,groupId]);
    if(!context) throw error(409,'TARIFF_CONTEXT_UNAVAILABLE','The service or facility tariff group is unavailable.');
    if(effectiveFrom<context.today) throw error(409,'BACKDATED_TARIFF',`${context.name} · Effective From cannot be before today in the facility time zone.`);
    const [inserted]=await tx.query(`INSERT INTO his.service_tariff_revisions(facility_id,service_id,tariff_group_id,effective_from,amount_minor,active)
      VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT (facility_id,service_id,tariff_group_id,effective_from) DO NOTHING RETURNING id`,[facilityId,serviceId,groupId,effectiveFrom,amountMinor,active]);
    if(!inserted) throw error(409,'TARIFF_DATE_CONFLICT',`${context.name} already has a revision for ${effectiveFrom}.`);
  }
}

const comparisonQuery=Type.Object({
  logicalId:Type.Optional(uuid),
  ...serviceFacilityQuery.properties,
  serviceId:Type.Optional(id),
  facilities:Type.Optional(Type.String({pattern:'^[A-Za-z0-9_-]+(,[A-Za-z0-9_-]+)*$',maxLength:6500})),
},exact);

async function tariffSnapshot(db:Queryable,facilities:string[],logicalId?:string,serviceFacility?:string,serviceId?:string) {
  return db.query(`
    SELECT f.id AS "facilityId",f.name AS facility,f.time_zone AS "timeZone",d.today::text AS today,
      s.id AS "serviceId",s.active AS "serviceActive",
      ARRAY(SELECT row_to_json(entry) FROM (
        SELECT g.id,g.name,g.code,g.comparison_id AS "comparisonId",c.name AS "comparisonName",
          coalesce(g.active AND m.active,false) AS available,p.current,p.next,p.scheduled
        FROM his.tariff_groups g
        LEFT JOIN his.facility_tariff_groups m ON (m.facility_id,m.tariff_group_id)=(g.facility_id,g.id)
        LEFT JOIN his.tariff_group_comparisons c ON c.id=g.comparison_id
        CROSS JOIN LATERAL (
          SELECT
            (SELECT row_to_json(r) FROM (SELECT id,effective_from::text AS "effectiveFrom",amount_minor AS "amountMinor",active
              FROM his.service_tariff_revisions WHERE (facility_id,service_id,tariff_group_id)=(f.id,s.id,g.id)
              AND effective_from<=d.today ORDER BY effective_from DESC LIMIT 1) r) AS current,
            (SELECT row_to_json(r) FROM (SELECT effective_from::text AS "effectiveFrom",amount_minor AS "amountMinor",active
              FROM his.service_tariff_revisions WHERE (facility_id,service_id,tariff_group_id)=(f.id,s.id,g.id)
              AND effective_from>d.today ORDER BY effective_from LIMIT 1) r) AS next,
            (SELECT count(*)::int FROM his.service_tariff_revisions WHERE (facility_id,service_id,tariff_group_id)=(f.id,s.id,g.id)
              AND effective_from>d.today) AS scheduled
        ) p WHERE g.facility_id=f.id AND (g.active AND m.active OR p.current IS NOT NULL OR p.scheduled>0)
        ORDER BY g.sort_order,g.code
      ) entry) AS groups
    FROM his.facilities f
    CROSS JOIN LATERAL (SELECT (statement_timestamp() AT TIME ZONE f.time_zone)::date AS today) d
    LEFT JOIN his.services s ON s.facility_id=f.id AND
      CASE WHEN $2::uuid IS NULL THEN f.id=$3 AND s.id=$4 ELSE s.logical_service_id=$2 END
    WHERE f.id=ANY($1::text[]) ORDER BY f.name,f.id`,[facilities,logicalId??null,serviceFacility??null,serviceId??null]);
}

export function registerTariffRoutes(app:FastifyInstance,db:Database,staff:(request:FastifyRequest,permission:string)=>Promise<Staff>) {
  const path='/api/v1/admin/services/:id/tariffs';
  app.post<{Params:Static<typeof params>;Body:TariffInput;Querystring:Static<typeof serviceFacilityQuery>}>(path,{schema:{params,body:tariffRevisionSchema,querystring:serviceFacilityQuery}},async(request,reply)=>{
    const actor=await staff(request,permissions.write);
    try {
      const result=await db.transaction(async tx=>{
        const facilityId=await serviceFacility(tx,actor,request.query.facilityId,true);
        await insertTariffRevisions(tx,facilityId,request.params.id,[request.body]);
        return (await tx.query(`SELECT id,effective_from::text AS "effectiveFrom",amount_minor AS "amountMinor",active
          FROM his.service_tariff_revisions WHERE facility_id=$1 AND service_id=$2 AND tariff_group_id=$3 AND effective_from=$4::date`,
          [facilityId,request.params.id,request.body.groupId,request.body.effectiveFrom]))[0];
      });
      return reply.code(201).send(result);
    } catch(e) {
      if((e as {code?:string}).code==='23505') throw error(409,'TARIFF_DATE_CONFLICT','A revision already exists for this effective date.');
      throw e;
    }
  });
  app.get<{Params:Static<typeof params>;Querystring:Static<typeof serviceFacilityQuery>}>(path+'/matrix',{schema:{params,querystring:serviceFacilityQuery}},async request=>{
    const facilityId=await serviceFacility(db,await staff(request,permissions.view),request.query.facilityId);
    const [result]=await tariffSnapshot(db,[facilityId],undefined,facilityId,request.params.id);
    return result;
  });
  app.get<{Querystring:Static<typeof comparisonQuery>}>('/api/v1/admin/services/tariff-comparison',
    {schema:{querystring:comparisonQuery}},async request=>{
      const actor=await staff(request,permissions.view);
      const {logicalId,facilityId,serviceId,facilities}=request.query;
      const allowed=new Set([actor.facilityId,...(await serviceGrants(db,actor)).map(g=>g.facilityId)]);
      const targets=facilities?[...new Set(facilities.split(','))]:[...allowed];
      if(targets.some(id=>!allowed.has(id))||facilityId&&!allowed.has(facilityId)) {
        throw error(403,'SERVICE_FACILITY_DENIED','Service access is not granted for this facility.');
      }
      if(logicalId) {
        const [visible]=await db.query('SELECT 1 FROM his.services WHERE logical_service_id=$1 AND facility_id=ANY($2::text[]) LIMIT 1',[logicalId,[...allowed]]);
        if(!visible) throw error(404,'SERVICE_IDENTITY_NOT_FOUND','Shared service identity was not found.');
      }
      const source=facilityId??actor.facilityId;
      return {items:await tariffSnapshot(db,targets,logicalId,source,serviceId)};
    });
  app.get<{Params:Static<typeof params>;Querystring:Static<typeof query>}>(path+'/resolve',{schema:{params,querystring:query}},async request=>{
    const facilityId=await serviceFacility(db,await staff(request,permissions.view),request.query.facilityId);const {groupId,businessDate}=request.query;checkDate(businessDate);
    const [result]=await db.query(`SELECT id,effective_from::text AS "effectiveFrom",amount_minor AS "amountMinor",active
      FROM his.service_tariff_revisions WHERE facility_id=$1 AND service_id=$2 AND tariff_group_id=$3 AND effective_from<=$4::date
      ORDER BY effective_from DESC LIMIT 1`,[facilityId,request.params.id,groupId,businessDate]);
    return result?.active?{status:'available',revision:result}:{status:'unavailable',reason:result?'inactive':'unconfigured',revision:result??null};
  });
  app.get<{Params:Static<typeof params>;Querystring:Static<typeof historyQuery>}>(path+'/history',{schema:{params,querystring:historyQuery}},async request=>{
    const facilityId=await serviceFacility(db,await staff(request,permissions.view),request.query.facilityId);const {groupId,businessDate,before,scheduledAfter}=request.query;
    checkDate(businessDate);if(before) checkDate(before);if(scheduledAfter) checkDate(scheduledAfter);
    const limit=Number(request.query.limit??5);
    const [result]=await db.query(`SELECT
      (SELECT row_to_json(x) FROM (SELECT id,effective_from::text AS "effectiveFrom",amount_minor AS "amountMinor",active,created_user AS "createdUser",created_at AS "createdAt" FROM his.service_tariff_revisions
        WHERE facility_id=$1 AND service_id=$2 AND tariff_group_id=$3 AND effective_from<=$4::date ORDER BY effective_from DESC LIMIT 1) x) AS current,
      ARRAY(SELECT row_to_json(x) FROM (SELECT id,effective_from::text AS "effectiveFrom",amount_minor AS "amountMinor",active,created_user AS "createdUser",created_at AS "createdAt" FROM his.service_tariff_revisions
        WHERE facility_id=$1 AND service_id=$2 AND tariff_group_id=$3 AND effective_from>$4::date AND ($7::date IS NULL OR effective_from>$7::date) ORDER BY effective_from LIMIT 51) x) AS scheduled,
      ARRAY(SELECT row_to_json(x) FROM (SELECT id,effective_from::text AS "effectiveFrom",amount_minor AS "amountMinor",active,created_user AS "createdUser",created_at AS "createdAt" FROM his.service_tariff_revisions
        WHERE facility_id=$1 AND service_id=$2 AND tariff_group_id=$3 AND ($5::date IS NULL OR effective_from<$5::date) AND effective_from <
          (SELECT max(effective_from) FROM his.service_tariff_revisions WHERE facility_id=$1 AND service_id=$2 AND tariff_group_id=$3 AND effective_from<=$4::date)
        ORDER BY effective_from DESC LIMIT $6) x) AS previous`,[facilityId,request.params.id,groupId,businessDate,before??null,limit+1,scheduledAfter??null]);
    const previous=result.previous as unknown[];const scheduled=result.scheduled as unknown[];
    return {current:result.current,scheduled:scheduled.slice(0,50),hasMoreScheduled:scheduled.length>50,
      previous:previous.slice(0,limit),hasMorePrevious:previous.length>limit};
  });
}
