import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Staff } from './domain.js';
import { AdministrationConfiguration, soapSections } from './services/admin-configuration.js';

const text=(maxLength:number)=>Type.String({maxLength});
const id=Type.String({minLength:1,maxLength:100});
const revision=Type.Integer({minimum:0});
const time=Type.String({pattern:'^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'});
const values=(...items:string[])=>Type.Union(items.map(item=>Type.Literal(item)));
const exact={additionalProperties:false};
const settingsInput=Type.Object({
  displayName:Type.Optional(text(120)),followUpDays:Type.Optional(Type.Integer({minimum:1,maximum:365})),revision,
},exact);
const visitInput=Type.Object({
  id:Type.Optional(id),code:text(16),name:text(120),description:text(240),
  color:values('teal','emerald','amber','violet','slate'),active:Type.Boolean(),revision,
},exact);
const soapInput=Type.Object({
  id:Type.Optional(Type.String({pattern:'^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$'})),
  departmentId:id,consultantId:Type.Union([id,Type.Null()]),
  section:Type.Union(soapSections.map(section=>Type.Literal(section))),priority:Type.Integer({minimum:1,maximum:9}),
  text:text(1500),isDefault:Type.Boolean(),active:Type.Boolean(),revision,
},exact);
const scheduleInput=Type.Object({
  consultantId:id,weekdays:Type.Array(Type.Integer({minimum:0,maximum:6}),{maxItems:7,uniqueItems:true}),
  morningStart:time,morningTokens:Type.Integer({minimum:1,maximum:100}),eveningStart:Type.Union([time,Type.Null()]),
  eveningTokens:Type.Integer({minimum:0,maximum:100}),slotMinutes:Type.Union([10,15,20,30].map(n=>Type.Literal(n))),revision,
},exact);
const scheduleDay=Type.Object({
  consultantId:id,date:Type.String({pattern:'^\\d{4}-\\d{2}-\\d{2}$'}),
  operation:Type.Union(['open','leave','publish'].map(value=>Type.Literal(value as 'open'|'leave'|'publish'))),
},exact);

export function registerConfiguration(app:FastifyInstance,config:AdministrationConfiguration,staff:(request:FastifyRequest,permission:string)=>Promise<Staff>) {
  const scope=async (request:FastifyRequest)=>(await staff(request,'admin.configuration.manage')).facilityId;
  const prefix='/api/v1/admin/configuration';
  app.get(prefix+'/settings',async request=>config.settings(await scope(request)));
  app.get(prefix+'/references',async request=>config.references(await scope(request)));
  app.get(prefix+'/visits',async request=>config.visits(await scope(request)));
  app.get(prefix+'/soap',async request=>config.soap(await scope(request)));
  app.get(prefix+'/schedule',async request=>config.schedule(await scope(request)));
  app.post<{Body:Static<typeof settingsInput>}>(prefix+'/settings',{schema:{body:settingsInput}},
    async request=>config.saveSettings(await scope(request),request.body));
  app.post<{Body:Static<typeof visitInput>}>(prefix+'/visits',{schema:{body:visitInput}},
    async request=>config.saveVisit(await scope(request),request.body));
  app.post<{Body:Static<typeof soapInput>}>(prefix+'/soap',{schema:{body:soapInput}},
    async request=>config.saveSoap(await scope(request),request.body));
  app.post<{Body:Static<typeof scheduleInput>}>(prefix+'/schedule',{schema:{body:scheduleInput}},
    async request=>config.saveSchedule(await scope(request),request.body));
  app.post<{Body:Static<typeof scheduleDay>}>(prefix+'/schedule/day',{schema:{body:scheduleDay}},
    async request=>config.scheduleDay(await scope(request),request.body.consultantId,request.body.date,request.body.operation));
}
