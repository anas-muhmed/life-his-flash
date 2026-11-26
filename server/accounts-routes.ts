import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Staff } from './domain.js';
import { accountPermissions as p } from './features.js';
import { AccountsService } from './services/accounts.js';

const exact={additionalProperties:false};
const uuid=Type.String({pattern:'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$'});
const params=Type.Object({id:uuid},exact);
const sort=Type.Optional(Type.Union([Type.Integer({minimum:0,maximum:2147483647}),Type.Null()]));
const common={sort,code:Type.String({maxLength:16}),name:Type.String({maxLength:120}),active:Type.Boolean()};
const revision=Type.Integer({minimum:0,maximum:2147483647});
const groupCreate=Type.Object({...common,parentId:uuid},exact);
const groupEdit=Type.Object({...common,parentId:Type.Optional(uuid),revision},exact);
const ledgerFields={...common,groupId:uuid,typeId:uuid,address:Type.Optional(Type.String({maxLength:500})),main:Type.Optional(Type.Boolean()),
  pan:Type.Optional(Type.String({maxLength:10})),gst:Type.Optional(Type.String({maxLength:15})),
  bank:Type.Optional(Type.String({maxLength:18})),ifsc:Type.Optional(Type.String({maxLength:11}))};
const ledgerCreate=Type.Object(ledgerFields,exact);
const ledgerEdit=Type.Object({...ledgerFields,revision},exact);
const typeCreate=Type.Object({name:Type.String({maxLength:40})},exact);

export function registerAccounts(app:FastifyInstance, service:AccountsService,
    staff:(request:FastifyRequest,permission:string)=>Promise<Staff>) {
  const prefix='/api/v1/accounts';
  app.get(prefix+'/groups',async request=>{
    await staff(request,p.groupsView);
    return service.groups();
  });
  app.post<{Body:Static<typeof groupCreate>}>(prefix+'/groups',{schema:{body:groupCreate}},async (request,reply)=>{
    await staff(request,p.groupsCreate);
    return reply.code(201).send(await service.createGroup(request.body));
  });
  app.post<{Body:Static<typeof groupEdit>;Params:Static<typeof params>}>(prefix+'/groups/:id/edit',
    {schema:{body:groupEdit,params}},async request=>{
      await staff(request,p.groupsEdit);
      return service.editGroup(request.params.id,request.body.revision,request.body);
    });
  app.get(prefix+'/ledgers',async request=>{
    await staff(request,p.ledgersView);
    return service.ledgerWorkspace();
  });
  app.post<{Body:Static<typeof ledgerCreate>}>(prefix+'/ledgers',{schema:{body:ledgerCreate}},async (request,reply)=>{
    await staff(request,p.ledgersCreate);
    return reply.code(201).send(await service.saveLedger(request.body));
  });
  app.post<{Body:Static<typeof ledgerEdit>;Params:Static<typeof params>}>(prefix+'/ledgers/:id/edit',
    {schema:{body:ledgerEdit,params}},async request=>{
      await staff(request,p.ledgersEdit);
      return service.saveLedger(request.body,request.params.id,request.body.revision);
    });
  const exportBody=Type.Object({format:Type.Union([Type.Literal('pdf'),Type.Literal('xlsx')])},exact);
  app.post<{Body:Static<typeof exportBody>}>(prefix+'/exports',{schema:{body:exportBody}},async(request,reply)=>{
    await staff(request,p.ledgersView);
    await service.recordExport(request.body.format);
    return reply.code(204).send();
  });
  app.post<{Body:Static<typeof typeCreate>}>(prefix+'/types',{schema:{body:typeCreate}},async (request,reply)=>{
    await staff(request,p.typesCreate);
    const {item,created}=await service.createType(request.body.name);
    return reply.code(created?201:200).send(item);
  });
}
