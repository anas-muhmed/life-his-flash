import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, startLab } from '../saas-pilot/lab.mjs';
import { configureLocalDemo, seedLocalDemo } from './local-demo.mjs';
import { accountPermissions } from '../../dist/server/features.js';
import { prepareControl, publishFixture, startCompanyWorker } from './control.mjs';

const financeReview=process.argv.slice(2).length===1&&process.argv[2]==='--finance-review';
if(process.argv.length>2&&!financeReview) throw new Error('Unknown preview argument.');
const directory=fileURLToPath(new URL(financeReview?'../../.finance-preview':'../../.company-preview',import.meta.url));
const lab=await startLab({directory});
let api,exited,worker;
try {
  const path=join(directory,'preview-secrets.json');
  const secret=()=>randomBytes(24).toString('base64url');
  const generated={
    operator:{login:'operator@company.test',password:secret(),runtime:secret()},
    signingKey:randomBytes(32).toString('base64url'),customers:['a','b'].map(fixture),
  };
  await writeFile(path,JSON.stringify(generated),{mode:0o600,flag:'wx'}).catch(error=>{
    if(error.code!=='EEXIST') throw error;
  });
  const {operator,signingKey,customers}=JSON.parse(await readFile(path,'utf8'));
  const company=await prepareControl(lab,operator);
  for(const customer of customers) {
    await publishFixture(lab,customer,operator.login);
    if(!financeReview) continue;
    const db=await lab.connect(customer.database);
    try {
      await db.query(`INSERT INTO his.role_permissions(role_id,permission)
        SELECT 'it-admin',unnest($1::text[]) ON CONFLICT DO NOTHING`,[Object.values(accountPermissions)]);
    } finally {await db.end();}
  }

  const demoPasswordPath=join(directory,'demo-password');
  if(financeReview) {
    await writeFile(demoPasswordPath,secret()+'\n',{mode:0o600,flag:'wx'}).catch(error=>{
      if(error.code!=='EEXIST') throw error;
    });
  }
  const demoPassword=await readFile(demoPasswordPath,'utf8').then(value=>value.trim()).catch(error=>{
    if(error.code!=='ENOENT') throw error;
    return null;
  });
  if(demoPassword!==null && (demoPassword.length<7 || demoPassword.length>256)) throw new Error('Invalid local demo password.');
  const localDemoAliases=demoPassword?await configureLocalDemo(lab,customers,operator,demoPassword):undefined;

  api=fork(fileURLToPath(new URL('../saas-preview-server.mjs',import.meta.url)),[],{
    env:{LANG:'C.UTF-8'},serialization:'advanced',
  });
  exited=new Promise(resolve=>api.once('exit',resolve));
  const stop=()=>{if(api.connected) api.disconnect();};
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  const ready=new Promise((resolve,reject)=>{
    api.once('message',resolve);
    api.once('error',reject);
    void exited.then(()=>reject(new Error('The Company Super Admin preview exited during startup.')));
  });
  api.send({company,localDemoAliases,financeReview,tenancy:{customers:[],memberships:{},signingKey:Buffer.from(signingKey,'base64url'),maxPools:3,connectionsPerPool:2}});
  const url=await ready;
  worker=await startCompanyWorker(lab,{pollMs:500});
  if(demoPassword) {
    for(const username of ['reception','reception-b']) {
      try { await seedLocalDemo(url,demoPassword,username); }
      catch(error) {console.warn(error instanceof Error?error.message:'Synthetic sample data could not be added.');}
    }
  }
  const credentials=fileURLToPath(new URL(financeReview?'../../finance-test-credentials':'../../company-test-credentials',import.meta.url));
  const temp=credentials+'.'+randomBytes(8).toString('hex');
  const login=(username,password,label)=>['Username: '+username+' ['+label+']','Password: '+password,''];
  const entries=localDemoAliases?Object.entries(localDemoAliases.staff).flatMap(([alias])=>
    login(alias,demoPassword,(alias.endsWith('-b')?'Hospital B':'Hospital A')+' · '+(alias.startsWith('it-admin')?(financeReview?'IT Admin, Finance Accounts and Administration':'IT Admin, Administration and OP review'):'Reception, OP registration and queue'))):[];
  const staff=customers.flatMap(customer=>[
    customer.hospitalName,
    ...(financeReview?['Finance Accounts: '+url+'/#accounts']:[]),
    'Administration: '+url+'/#admin',
    ...login('it.admin@'+customer.slug+'.pilot.test',customer.staffPasswords['it.admin@lifehis.test'],'IT Admin, for Administration login'),
    'OP Management: '+url+'/#op',
    ...login('reception.one@'+customer.slug+'.pilot.test',customer.staffPasswords['reception.one@lifehis.test'],'OP Reception, for patient registration and appointments'),
  ]);
  try {
    await writeFile(temp,['LIFE HIS synthetic company preview','',...(financeReview?['Finance Accounts',url+'/#accounts','']:[]),'Company Super Admin',url+'/superadmin',
      ...login(localDemoAliases?'super-admin':operator.login,demoPassword??operator.password,'Company Operator, for hospital onboarding'),...(localDemoAliases?entries:staff)].join('\n'),{mode:0o600,flag:'wx'});
    await rename(temp,credentials);
  } finally {await rm(temp,{force:true});}
  console.log('Company Super Admin '+url+'/superadmin');
  console.log('Tester logins '+credentials);
  if((await exited)!==0) process.exitCode=1;
} finally {
  if(api?.connected) api.disconnect();
  if(exited) await exited;
  try {await worker?.stop();} finally {await lab.stop();}
}
