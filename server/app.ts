import { randomUUID } from 'node:crypto';
import fastify, { LogController } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import staticFiles from '@fastify/static';
import swagger from '@fastify/swagger';
import { Database, emptyMetrics, requestQueries, requestAudit } from './db.js';
import { DomainError, permissions } from './domain.js';
import type { FastifyRequest } from 'fastify';
import type { Registration } from './domain.js';
import { IdentityRepository } from './repositories/identity.js';
import { ReadRepository } from './repositories/reads.js';
import type { SearchKind } from './repositories/reads.js';
import { AuthService } from './services/auth.js';
import { TenantAccess } from './tenancy/access.js';
import type { TenantConfig } from './tenancy/access.js';
import { TenantPools } from './tenancy/pools.js';
import { mobileNumber, RegistrationService } from './services/registration.js';
import * as schema from './contracts.js';
import { SchedulingService } from './services/scheduling.js';
import { QueueService } from './services/queue.js';

import { DepartmentService } from './services/departments.js';
import { ServiceCenterService } from './services/service-centers.js';

import { HospitalAccess } from './services/hospital-access.js';
import { AdministrationConfiguration } from './services/admin-configuration.js';
import { registerConfiguration } from './admin-configuration-routes.js';
import { registerServiceCatalogue } from './service-catalogue-routes.js';
import { registerTariffRoutes } from './tariff-routes.js';
import { registerAccounts } from './accounts-routes.js';
import { registerAdministrationGroups } from './administration-group-routes.js';
import { AdministrationGroupService } from './services/administration-groups.js';
import { AccountsService } from './services/accounts.js';
import { patientChartPermission } from './features.js';
import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import { CompanyStore } from './company/store.js';
import type { CompanyConfig } from './company/store.js';
import { registerCompany } from './company/routes.js';

const SESSION = 'lifehis_staff';
const service = '/api/v1';
const safeDatabaseCode = (code: string | undefined) => /^[0-9A-Z]{5}$/.test(code ?? '') ? code : undefined;

function searchInput(value: string): { kind: SearchKind; term: string } {
  const term = value.trim().replace(/\s+/g, ' ');
  if (/^LH-\d{2}-\d{5,}$/i.test(term)) return { kind: 'uhid', term: term.toUpperCase() };
  const mobile = mobileNumber(term);
  if (mobile) return { kind: 'mobile', term: mobile };
  if (term.length >= 2 && /^[\p{L}\p{M}][\p{L}\p{M}\p{N} .'’-]*$/u.test(term)) return { kind: 'name', term };
  throw new DomainError(400, 'INVALID_SEARCH', 'Enter a name prefix, a complete UHID or a 10-digit mobile number.');
}

export type AppOptions = ({
  databaseUrl: string;
  tenancy?: never;
} | {
  tenancy: TenantConfig;
  databaseUrl?: never;
}) & {
  poolMax?: number;
  staticPath?: string;
  secureCookies?: boolean;
  timing?: boolean;
  logger?: boolean;
  company?: CompanyConfig;
  localDemoAliases?: { staff:Readonly<Record<string,string>>; company:Readonly<Record<string,string>> };
}

export async function makeApp(options: AppOptions) {
  if(options.company && !options.tenancy) throw new Error('Company onboarding requires hospital database routing.');
  if(options.localDemoAliases && (!options.company || options.secureCookies)) {
    throw new Error('Demo aliases require the isolated company preview.');
  }
  const company=options.company?new CompanyStore(options.company):undefined;
  const access=options.tenancy?new TenantAccess(options.tenancy,company):undefined;
  const db=new Database(options.tenancy && access?new TenantPools(access,options.tenancy):options.databaseUrl!,options.poolMax);
  const auth = new AuthService(new IdentityRepository(db),(id,login)=>access?.hasMembership(id,login)??false);
  const bindTenant=(id:string)=>{
    const context=requestAudit.getStore();
    if(!context || (context.tenantId && context.tenantId!==id)) {
      throw new DomainError(401,'SIGN_IN_REQUIRED','Sign in to continue.');
    }
    context.tenantId=id;
  };
  const sessionToken=async(request:FastifyRequest)=>{
    const cookie=request.cookies[SESSION];
    if(!access) return cookie;
    const {token,tenantId}=await access.open(cookie);
    bindTenant(tenantId);
    return token;
  };
  const scopedStaff = async (request: FastifyRequest, permission?: string) => {
    const staff = await auth.requireStaff(await sessionToken(request), permission, request.headers['x-his-staff-context']);
    const context = requestAudit.getStore();
    if (context) context.actor = {id: staff.id, name: staff.displayName, facility: staff.facilityId};
    return staff;
  };
  const reads = new ReadRepository(db);
  const registrations = new RegistrationService(db);
  const scheduling = new SchedulingService(db);
  const departments = new DepartmentService(db);
  const centers = new ServiceCenterService(db);
  const queue = new QueueService(db);
  const hospitalAccess = new HospitalAccess(db);
  const app = fastify({
    trustProxy: false,
    logger: options.logger ?? true,
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    bodyLimit: 8192,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });
  db.pool?.on('error', error => {
    const code = (error as Error & { code?: string }).code;
    app.log.warn({ dbCode: safeDatabaseCode(code) }, 'Idle PostgreSQL connection closed');
  });
  const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: options.secureCookies ?? false, path: '/api' };

  await app.register(helmet, {
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: options.secureCookies ? [] : null } },
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  await app.register(swagger, { openapi: { info: { title: 'LIFE HIS Flash', version: '0.1.0' } } });

  app.addHook('onClose', async () => { await db.close(); });
  if(company) app.addHook('onClose',async()=>{await company.pool.end();});
  app.addHook('onRequest', (request, reply, next) => {
    const metrics = emptyMetrics();
    reply.header('x-request-id', request.id);
    if (request.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
    requestQueries.run(metrics, () => requestAudit.run({ip: request.ip, request: request.id}, next));
  });
  app.addHook('preHandler', async request => {
    if (request.method !== 'POST' || !request.headers.origin) return;
    const expectedProtocol = options.secureCookies ? 'https://' : 'http://';
    if (request.headers.origin !== expectedProtocol + request.headers.host) {
      throw new DomainError(403, 'ORIGIN_DENIED', 'The request origin is not allowed.');
    }
  });
  app.addHook('onSend', async (request, reply, payload) => {
    if (!request.routeOptions.url?.startsWith('/api/')) return payload;
    const measures = requestQueries.getStore();
    if (measures && options.timing) {
      reply.header('server-timing', [
        'db;dur=' + measures.totalMs.toFixed(3),
        'dbmax;dur=' + measures.maxMs.toFixed(3),
        'queries;desc="' + measures.calls + '"',
        'acquire;dur=' + measures.acquireMs.toFixed(3),
      ].join(', '));
    }
    request.log.info({
      route: request.routeOptions.url, method: request.method, status: reply.statusCode,
      latencyMs: reply.elapsedTime,
      requestBytes: Number(request.headers['content-length'] || 0),
      responseBytes: typeof payload === 'string' ? Buffer.byteLength(payload) : Buffer.isBuffer(payload) ? payload.length : 0,
      db: measures,
      pool: db.stats(),
    }, 'HIS API request');
    return payload;
  });
  app.setErrorHandler((error, request, reply) => {
    const err = error as { statusCode?: number; code?: string; validation?: unknown; message?: string };
    let status = error instanceof DomainError ? error.status : err.validation ? 400 : err.statusCode ?? 500;
    const temporaryDB = ['55P03', '57014', '40P01', '40001', 'ECONNREFUSED', '57P01'].includes(err.code ?? '');
    if (temporaryDB) status = 503;
    const code = error instanceof DomainError ? error.code : err.validation ? 'INVALID_INPUT' :
      status === 429 ? 'RATE_LIMITED' : status === 503 ? 'TEMPORARILY_UNAVAILABLE' : status < 500 ? 'REQUEST_REJECTED' : 'SERVER_ERROR';
    const message = error instanceof DomainError ? error.message : err.validation ? 'Check the supplied fields.' :
      status === 429 ? 'Too many attempts. Try again shortly.' : status === 503 ? 'Service temporarily unavailable. Retry the same submission.' :
        status < 500 ? 'The request could not be accepted.' : 'The operation could not be completed.';
    request.log[status >= 500 ? 'error' : 'warn']({ code, status, route: request.routeOptions.url, dbCode: safeDatabaseCode(err.code) }, 'HIS API rejected');
    return reply.code(status).send({ code, message, requestId: request.id });
  });

  app.get('/health', async () => ({ status: 'ok' }));
  app.get(service + '/openapi.json', { schema: { hide: true } }, async () => app.swagger());
  app.get('/ready', async (_request, reply) => {
    // Router readiness does not open all customer pools; provisioning checks them separately.
    try {
      if(company) {
        await company.ready();
        return {status:'ready',scope:'router-and-directory'};
      }
      if(access) return {status:'ready',scope:'router'};
      await reads.ready();
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  app.post<{ Body: schema.In }>(service + '/auth/sign-in', {
    schema: { body: schema.signIn, response: { 200: schema.staff } },
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const entered=request.body.login.trim().toLowerCase();
    const aliases=options.localDemoAliases?.staff;
    const login=aliases && Object.hasOwn(aliases,entered)?aliases[entered]:entered;
    const tenantId=await access?.forLogin(login);
    if(tenantId) bindTenant(tenantId);
    const start=await auth.signIn(login,request.body.password);
    const token=access && tenantId?access.seal(tenantId,start.token):start.token;
    reply.setCookie(SESSION, token, { ...cookieOptions, maxAge: start.maxAge });
    return start.staff;
  });
  app.post(service + '/auth/sign-out', async (request, reply) => {
    if (request.headers['x-his-staff-context'] !== undefined) await scopedStaff(request);
    if(request.cookies[SESSION]) await auth.signOut(await sessionToken(request));
    return reply.clearCookie(SESSION, cookieOptions).code(204).send();
  });
  app.get(service + '/me', { schema: { response: { 200: schema.staff } } },
    request => scopedStaff(request));

  app.get(service + '/dashboard/summary', { schema: { response: { 200: schema.dashboardSummary } } }, async request => {
    const staff = await scopedStaff(request, permissions.dashboardView);
    return reads.dashboard(staff.facilityId);
  });

  app.get(service + '/op/registration-options', { schema: { response: { 200: schema.masters } } }, async request => {
    const staff = await scopedStaff(request, permissions.registrationView);
    return reads.options(staff.facilityId);
  });
  app.get(service + '/admin/core-masters', { schema: { response: { 200: schema.masterAdmin } } }, async request => {
    const staff = await scopedStaff(request, permissions.mastersView);
    const masters = await reads.options(staff.facilityId,false);
    return { ...masters, roles: await reads.masterRoles(staff.facilityId) };
  });

  app.post<{ Body: schema.Search }>(service + '/patients/search', {
    schema: { body: schema.search, response: { 200: schema.searchResults } },
    config: { rateLimit: { max: 150, timeWindow: '1 minute', keyGenerator: request => request.cookies[SESSION] ?? request.ip } },
  }, async request => {
    const staff = await scopedStaff(request, permissions.patientSearch);
    const { kind, term } = searchInput(request.body.term);
    return reads.patients(staff.facilityId, kind, term);
  });
  app.get<{ Params: schema.PatientId }>(service + '/patients/:id', {
    schema: { params: schema.patientId, response: { 200: schema.patient } },
  }, async request => {
    const staff = await scopedStaff(request, permissions.patientSearch);
    const patient = await reads.patient(staff.facilityId, request.params.id);
    if (!patient) throw new DomainError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
    return patient;
  });
  app.get<{ Querystring: schema.QueueFilter }>(service + '/op/queue', {
    schema: { querystring: schema.queueFilter, response: { 200: schema.queue } },
  }, async request => {
    const staff = await scopedStaff(request, permissions.queueView);
    return reads.queue(staff.facilityId, request.query.consultantId ?? null);
  });
  app.post<{ Body: Registration }>(service + '/patients/registrations', {
    schema: { body: schema.registration, headers: schema.registrationKey,
      response: { 200: schema.registrationResult, 201: schema.registrationResult } },
  }, async (request, reply) => {
    const staff = await scopedStaff(request, permissions.registrationCreate);
    const key = request.headers['idempotency-key'] as string;
    const { result, replayed } = await registrations.register(staff, request.body, key, request.id);
    return reply.code(replayed ? 200 : 201).header('idempotency-replayed', replayed ? 'true' : 'false').send(result);
  });

  app.get<{Querystring:schema.ScheduleQuery}>(service+'/op/schedule',{
    schema:{querystring:schema.scheduleQuery,response:{200:schema.scheduleResult}},
  },async request=>scheduling.schedule(await scopedStaff(request,permissions.appointmentView),request.query.day));
  app.post<{Body:schema.Booking}>(service+'/op/appointments',{
    schema:{body:schema.booking,headers:schema.registrationKey,response:{200:schema.bookingResult,201:schema.bookingResult}},
  },async (request,reply)=>{
    const result=await scheduling.book(await scopedStaff(request,permissions.appointmentBook),request.body,
      request.headers['idempotency-key'] as string,request.id);
    return reply.code(result.replayed?200:201).send(result);
  });
  app.post<{Params:schema.PatientId}>(service+'/op/appointments/:id/cancel',{
    schema:{params:schema.patientId,response:{200:schema.appointment}},
  },async request=>scheduling.cancel(await scopedStaff(request,permissions.appointmentCancel),request.params.id,request.id));
  app.post<{Params:schema.PatientId}>(service+'/op/appointments/:id/check-in',{
    schema:{params:schema.patientId,response:{200:schema.checkInResult}},
  },async request=>scheduling.checkIn(await scopedStaff(request,permissions.appointmentCheckIn),request.params.id,request.id));
  app.post<{Body:schema.QueueCommand}>(service+'/op/queue/actions',{
    schema:{body:schema.queueCommand,response:{200:schema.queueCommandResult}},
  },async request=>queue.change(await scopedStaff(request,permissions.queueManage),request.body,request.id));

  const centerPath = service + '/admin/service-centers';
  app.get<{Querystring:schema.CenterSearch}>(centerPath,{schema:{querystring:schema.centerSearch}},async request => {
    const staff = await scopedStaff(request,permissions.centerView);
    return centers.list(staff.facilityId,request.query.q ?? '',request.query.after ?? '');
  });
  app.post<{Body:schema.CenterCreate}>(centerPath,{schema:{body:schema.centerCreate}},async (request,reply) => {
    const staff = await scopedStaff(request,permissions.centerWrite);
    return reply.code(201).send(await centers.create(staff.facilityId,request.body));
  });
  app.post<{Params:schema.PatientId;Body:schema.CenterEdit}>(centerPath+'/:id/edit',
    {schema:{params:schema.patientId,body:schema.centerEdit}},async request => {
      const staff = await scopedStaff(request,permissions.centerWrite);
      return centers.change(staff.facilityId,request.params.id,request.body.revision,request.body);
    });
  app.post<{Params:schema.PatientId;Body:schema.CenterActive}>(centerPath+'/:id/status',
    {schema:{params:schema.patientId,body:schema.centerActive}},async request => {
      const staff = await scopedStaff(request,permissions.centerWrite);
      return centers.change(staff.facilityId,request.params.id,request.body.revision,request.body.active);
    });

  const departmentPath = service + '/admin/departments';
  app.get<{Querystring:schema.CenterSearch}>(departmentPath,{schema:{querystring:schema.centerSearch}},async request => {
    const staff=await scopedStaff(request,permissions.departmentView);
    return departments.list(staff.facilityId,request.query.q ?? '',request.query.after ?? '');
  });
  app.post<{Body:schema.DepartmentCreate}>(departmentPath,{schema:{body:schema.departmentCreate}},async (request,reply) => {
    const staff=await scopedStaff(request,permissions.departmentWrite);
    return reply.code(201).send(await departments.create(staff.facilityId,request.body,request.body.active));
  });
  app.post<{Params:schema.DepartmentParams;Body:schema.DepartmentEdit}>(departmentPath+'/:id/edit',
    {schema:{params:schema.departmentParams,body:schema.departmentEdit}},async request => {
      const staff=await scopedStaff(request,permissions.departmentWrite);
      return departments.change(staff.facilityId,request.params.id,request.body.revision,request.body);
    });
  app.post<{Params:schema.DepartmentParams;Body:schema.CenterActive}>(departmentPath+'/:id/status',
    {schema:{params:schema.departmentParams,body:schema.centerActive}},async request => {
      const staff=await scopedStaff(request,permissions.departmentWrite);
      return departments.change(staff.facilityId,request.params.id,request.body.revision,request.body.active);
    });

  const roleInput=Type.Object({
    name:Type.String({maxLength:90}),description:Type.String({maxLength:240}),active:Type.Boolean(),
    revision:Type.Optional(Type.Integer({minimum:0})),
    permissions:Type.Array(Type.String({maxLength:80}),{maxItems:100}),
  },{additionalProperties:false});
  const roleParams=Type.Object({id:Type.String({pattern:'^hospital-[a-f0-9-]{36}$'})});
  const mappingInput=Type.Object({
    employeeId:Type.String({minLength:1,maxLength:100}), roleId:roleParams.properties.id, assigned:Type.Boolean(),
  },{additionalProperties:false});
  app.get(service+'/admin/access',async request=>hospitalAccess.list(await scopedStaff(request,'admin.roles.manage')));
  app.post<{Body:Static<typeof roleInput>}>(service+'/admin/access/roles',{schema:{body:roleInput}},async request=>
    hospitalAccess.save(await scopedStaff(request,'admin.roles.manage'),null,request.body));
  app.post<{Params:Static<typeof roleParams>;Body:Static<typeof roleInput>}>(service+'/admin/access/roles/:id',
    {schema:{params:roleParams,body:roleInput}},async request=>
      hospitalAccess.save(await scopedStaff(request,'admin.roles.manage'),request.params.id,request.body));
  app.post<{Body:Static<typeof mappingInput>}>(service+'/admin/access/mapping',{schema:{body:mappingInput}},async request=>
    hospitalAccess.assign(await scopedStaff(request,'admin.roles.manage'),request.body.employeeId,request.body.roleId,request.body.assigned));
  app.get(service+'/ip/patient-chart/capability',async request=>{
    await scopedStaff(request,patientChartPermission);
    return {allowed:true,syntheticCapability:true};
  });
  if(company) registerCompany(app,company,options.secureCookies??false,options.localDemoAliases?.company);
  else {
    app.get('/superadmin',async (_request,reply)=>reply.code(403).send({code:'ACCESS_DENIED'}));
    app.all(service+'/superadmin/*',async (_request,reply)=>reply.code(403).send({code:'ACCESS_DENIED'}));
  }

  const auditQuery=Type.Object({
    source:Type.Optional(Type.String({maxLength:90})),
    q:Type.Optional(Type.String({maxLength:100})),
    action:Type.Optional(Type.Union([Type.Literal('INSERT'),Type.Literal('UPDATE'),Type.Literal('DELETE')])),
    before:Type.Optional(Type.String({pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$'})),
    sourceKey:Type.Optional(Type.String({maxLength:90})),
    eventKey:Type.Optional(Type.String({pattern:'^[0-9]{1,18}$'})),
  },{additionalProperties:false});
  app.get<{Querystring:Static<typeof auditQuery>}>(service+'/admin/audit',{schema:{querystring:auditQuery}},async request=>{
    const staff=await scopedStaff(request,'admin.audit.view');
    const {source,action,before,sourceKey,eventKey,q}=request.query;
    if([before,sourceKey,eventKey].filter(value=>value!==undefined).length%3!==0
        || (before && !Number.isFinite(Date.parse(before)))) {
      throw new DomainError(400,'INVALID_CURSOR','Select a valid audit cursor.');
    }
    const rows=await db.query<{time:string;source:string;eventId:string}>(`
      SELECT to_char(occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time,
        source_table AS source,event_id::text AS "eventId",operation AS action,actor_name AS "actorName",
        actor_id AS "actorId",record_id AS record,prior,after
      FROM (SELECT * FROM his.admin_audit_feed UNION ALL SELECT * FROM his.administration_group_audit UNION ALL SELECT * FROM his.service_catalogue_audit) activity
      WHERE facility_id=$1 AND ($2::text IS NULL OR source_table=$2) AND ($3::text IS NULL OR operation=$3)
        AND ($4::timestamptz IS NULL OR (occurred_at,source_table,event_id)<($4::timestamptz,$5::text,$6::bigint))
      AND ($7::text IS NULL OR strpos(lower(concat_ws(' ',actor_name,source_table,operation,record_id::text)),lower($7))>0)
      ORDER BY occurred_at DESC,source_table DESC,event_id DESC LIMIT 51`,
      [staff.facilityId,source??null,action??null,before??null,sourceKey??null,eventKey??null,q?.trim()||null]);
    const last=rows.length===51?rows[49]:undefined;
    return {items:rows.slice(0,50),next:last?{before:last.time,sourceKey:last.source,eventKey:last.eventId}:null};
  });

  const configuration=new AdministrationConfiguration(db);
  registerConfiguration(app,configuration,scopedStaff);
  registerServiceCatalogue(app,db,scopedStaff);
  registerTariffRoutes(app,db,scopedStaff);
  registerAccounts(app,new AccountsService(db),scopedStaff);
  registerAdministrationGroups(app,new AdministrationGroupService(db),scopedStaff);

  if (options.staticPath) await app.register(staticFiles, { root: options.staticPath });
  return app;
}
