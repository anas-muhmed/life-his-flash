import { createHash, randomBytes } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { DomainError } from '../domain.js';
import { checkPassword, hashPassword } from '../services/auth.js';
import type { CompanyStore } from './store.js';

const base='/api/v1/superadmin';
const session='lifehis_company';
const lifetime=4*60*60;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const dummyCredential='a'.repeat(32)+':'+'0'.repeat(128);
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
const text=(maxLength:number,minLength=1)=>Type.String({minLength,maxLength});
const loginPattern=/^[a-z0-9][a-z0-9._+-]*@[a-z0-9][a-z0-9.-]*\.test$/;
const input=Type.Object({
  code:text(24,3), name:text(100), address:text(240), siteName:text(100), location:text(100),
  contactName:text(90), contactRole:text(90,0), phone:Type.String({pattern:'^[0-9]{10}$'}),
  adminLogin:text(120),adminPassword:text(128,12),receptionLogin:text(120),receptionPassword:text(128,12),
},{additionalProperties:false});
const signIn=Type.Object({login:text(150),password:text(256)},{additionalProperties:false});
const params=Type.Object({id:Type.String({format:'uuid'})},{additionalProperties:false});
const activityQuery=Type.Object({
  customerId:Type.Optional(Type.String({format:'uuid'})),
  before:Type.Optional(Type.String({pattern:'^[1-9][0-9]{0,18}$'})),
  limit:Type.Optional(Type.String({pattern:'^(?:[1-9][0-9]?|100)$'})),
},{additionalProperties:false});

export function registerCompany(app:FastifyInstance, store:CompanyStore, secure:boolean, aliases?:Readonly<Record<string,string>>) {
  const cookie={httpOnly:true,sameSite:'strict' as const,secure,path:base};
  const operator=async(request:FastifyRequest)=>{
    const token=request.cookies[session];
    const principal=token && tokenPattern.test(token) && await store.operator(hash(token));
    if(!principal) throw new DomainError(401,'COMPANY_SIGN_IN_REQUIRED','Sign in with a company operator account.');
    return principal;
  };
  app.get('/superadmin',async (_request,reply)=>reply.redirect('/company.html'));
  app.post<{Body:Static<typeof signIn>}>(base+'/auth/sign-in',{
    schema:{body:signIn},config:{rateLimit:{max:12,timeWindow:'1 minute'}},
  },async(request,reply)=>{
    const entered=request.body.login.trim().toLowerCase();
    const login=aliases && Object.hasOwn(aliases,entered)?aliases[entered]:entered;
    const credential=await store.credential(login);
    const valid=await checkPassword(request.body.password,credential?.passwordHash??dummyCredential);
    if(!valid || !credential) throw new DomainError(401,'COMPANY_INVALID_CREDENTIALS','Company sign-in failed.');
    const token=randomBytes(32).toString('base64url');
    const prior=request.cookies[session];
    if(prior && tokenPattern.test(prior)) await store.revoke(hash(prior));
    await store.issue(hash(token),credential.id,lifetime);
    reply.setCookie(session,token,{...cookie,maxAge:lifetime});
    return {name:credential.name};
  });
  app.post(base+'/auth/sign-out',async(request,reply)=>{
    await operator(request);
    await store.revoke(hash(request.cookies[session]!));
    return reply.clearCookie(session,cookie).code(204).send();
  });
  app.get(base+'/me',async request=>({name:(await operator(request)).name}));
  app.get(base+'/customers',async request=>{
    await operator(request);
    return store.list();
  });
  app.get<{Params:Static<typeof params>}>(base+'/customers/:id',{schema:{params}},async request=>{
    await operator(request);
    return store.customer(request.params.id);
  });
  app.get<{Querystring:Static<typeof activityQuery>}>(base+'/activity',{schema:{querystring:activityQuery}},async request=>{
    await operator(request);
    const {customerId,before,limit}=request.query;
    if(before && BigInt(before)>9223372036854775807n) {
      throw new DomainError(400,'INVALID_ACTIVITY_CURSOR','The activity page could not be opened.');
    }
    if(limit===undefined) return store.activity(customerId,before);
    const pageSize=Number(limit);
    const rows=await store.activity(customerId,before,pageSize+1);
    const items=rows.slice(0,pageSize);
    return {items,nextBefore:rows.length>pageSize?items.at(-1)?.id:null};
  });
  app.post<{Body:Static<typeof input>}>(base+'/customers',{schema:{body:input},
    config:{rateLimit:{max:20,timeWindow:'1 minute'}},
  },async(request,reply)=>{
    const actor=await operator(request);
    const {adminPassword,receptionPassword,...form}=request.body;
    const fields={...form,code:form.code.trim().toUpperCase(),name:form.name.trim(),address:form.address.trim(),
      siteName:form.siteName.trim(),location:form.location.trim(),contactName:form.contactName.trim(),
      contactRole:form.contactRole.trim(),adminLogin:form.adminLogin.trim().toLowerCase(),receptionLogin:form.receptionLogin.trim().toLowerCase()};
    if(!/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(fields.code) ||
       [fields.name,fields.address,fields.siteName,fields.location,fields.contactName].some(value=>!value) ||
       !loginPattern.test(fields.adminLogin) || !loginPattern.test(fields.receptionLogin) || fields.adminLogin===fields.receptionLogin) {
      throw new DomainError(400,'INVALID_CUSTOMER','Enter the required fields, a valid code and two different .test email addresses.');
    }
    const [adminHash,receptionHash]=await Promise.all([hashPassword(adminPassword),hashPassword(receptionPassword)]);
    const created=await store.onboard({...fields,adminHash,receptionHash},actor.id);
    return reply.code(202).send(created);
  });
  for(const action of ['retry','activate'] as const) {
    app.post<{Params:Static<typeof params>}>(base+'/customers/:id/'+action,{schema:{params}},async(request,reply)=>{
      const actor=await operator(request);
      await store.request(request.params.id,action,actor.id);
      return reply.code(202).send({queued:true});
    });
  }
}
