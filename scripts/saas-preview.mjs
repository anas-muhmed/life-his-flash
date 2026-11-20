import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { fixture, startLab } from './saas-pilot/lab.mjs';

const lab=await startLab();
let worker, exited;
try {
  const customers=['a','b'].map(fixture);
  const provisioned=await Promise.all(customers.map(lab.provision));
  const staff=Object.fromEntries(customers.flatMap(customer=>
    Object.entries(customer.staffPasswords).map(([login,password])=>
      [login.replace('@lifehis.test','@'+customer.slug+'.pilot.test'),password])));
  const memberships=Object.fromEntries(customers.flatMap(customer=>
    Object.keys(staff).filter(login=>login.endsWith('@'+customer.slug+'.pilot.test')).map(login=>[login,customer.id])));
  worker=fork(fileURLToPath(new URL('./saas-preview-server.mjs',import.meta.url)),[],{
    env:{LANG:'C.UTF-8'},serialization:'advanced',
  });
  exited=new Promise(resolve=>worker.once('exit',resolve));
  const stop=()=>{ if(worker.connected) worker.disconnect(); };
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  const ready=new Promise((resolve,reject)=>{
    worker.once('message',resolve);
    worker.once('error',reject);
    void exited.then(()=>reject(new Error('The synthetic SaaS server exited during startup.')));
  });
  worker.send({customers:provisioned.map(item=>item.route),memberships,
    signingKey:randomBytes(32),maxPools:2,connectionsPerPool:2});
  const url=await ready;
  const credentials=fileURLToPath(new URL('../test-credentials',import.meta.url));
  const temporary=credentials+'.'+randomBytes(8).toString('hex');
  const lines=Object.entries(staff).map(([login,password])=>login.padEnd(36)+password);
  try {
    await writeFile(temporary,['LIFE HIS synthetic tester logins',url,'',
      'Username'.padEnd(36)+'Password',...lines,''].join('\n'),{mode:0o600,flag:'wx'});
    await rename(temporary,credentials);
  } finally {
    await rm(temporary,{force:true});
  }
  console.log('LIFE HIS synthetic SaaS review at '+url);
  console.log('Local tester credentials are in '+credentials);
  if((await exited)!==0) process.exitCode=1;
} finally {
  if(worker?.connected) worker.disconnect();
  if(exited) await exited;
  await lab.stop();
}
