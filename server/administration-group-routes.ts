import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Staff } from './domain.js';
import { administrationGroupPermissions as permissions } from './features.js';
import type { AdministrationGroupService } from './services/administration-groups.js';

const exact={additionalProperties:false};
const uuid=Type.String({pattern:'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$'});
const mapping=Type.Union([uuid,Type.Null()]);
const fields={
  gtype:Type.Union([Type.Literal('Billing Group'),Type.Literal('Service Group'),Type.Literal('Drug Group')]),
  code:Type.String({minLength:2,maxLength:16}),name:Type.String({minLength:1,maxLength:120}),
  parentId:mapping,active:Type.Boolean(),opInc:mapping,ipInc:mapping,opDisc:mapping,ipDisc:mapping,
};
const create=Type.Object(fields,exact);
const edit=Type.Object({...fields,revision:Type.Integer({minimum:0,maximum:2147483647})},exact);

export function registerAdministrationGroups(app:FastifyInstance,service:AdministrationGroupService,
    staff:(request:FastifyRequest,permission:string)=>Promise<Staff>) {
  const path='/api/v1/admin/groups';
  app.get(path,async request=>{
    const actor=await staff(request,permissions.view);
    return service.workspace(actor.facilityId);
  });
  app.post<{Body:Static<typeof create>}>(path,{schema:{body:create}},async (request,reply)=>{
    const actor=await staff(request,permissions.write);
    return reply.code(201).send(await service.save(actor.facilityId,request.body));
  });
  app.post<{Body:Static<typeof edit>;Params:{id:string}}>(path+'/:id/edit',
    {schema:{body:edit,params:Type.Object({id:uuid},exact)}},async request=>{
      const actor=await staff(request,permissions.write);
      return service.save(actor.facilityId,request.body,{id:request.params.id,revision:request.body.revision});
    });
}
