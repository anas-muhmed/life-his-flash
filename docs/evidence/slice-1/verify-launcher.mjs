import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, stat } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';

for (const signal of ['SIGTERM', 'SIGINT']) {
  const processHandle = spawn(process.execPath, ['scripts/local.mjs'], {
    env: { ...process.env, PORT:'0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output='';
  processHandle.stdout.setEncoding('utf8').on('data',chunk=>{output+=chunk;});
  processHandle.stderr.resume();
  const exit=once(processHandle,'exit');
  try {
    let origin;
    for (let i=0; i<150 && !origin && processHandle.exitCode===null; i++) {
      origin=/available at (http:\/\/127\.0\.0\.1:\d+)/.exec(output)?.[1];
      if (!origin) await pause(100);
    }
    assert.ok(origin,'Local process failed to become ready');
    const path='../work/lifehis-slice1/local/credentials.json';
    assert.equal((await stat(path)).mode & 0o777,0o600);
    const {staff}=JSON.parse(await readFile(path,'utf8'));
    const login='reception.one@lifehis.test';
    const send=(path,opts)=>fetch(origin+path,opts);
    assert.deepEqual(await (await send('/ready')).json(),{status:'ready'});
    assert.match(await (await send('/')).text(),/LIFE HIS Flash/);
    const auth=await send('/api/v1/auth/sign-in',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({login,password:staff[login]})});
    assert.equal(auth.status,200);
    const cookie=auth.headers.getSetCookie()[0].split(';')[0];
    assert.equal((await (await send('/api/v1/me',{headers:{cookie}})).json()).id,'REC01');
    assert.equal((await send('/api/v1/auth/sign-out',{method:'POST',headers:{cookie}})).status,204);
    processHandle.kill(signal);
    const timer=AbortSignal.timeout(15000);
    const timeout=new Promise((_,reject)=>timer.addEventListener('abort',()=>reject(Error('Launcher exit timed out')),{once:true}));
    assert.deepEqual(await Promise.race([exit,timeout]),[0,null]);
    assert.match(output,/API pool and PostgreSQL stopped/);
    await assert.rejects(send('/ready',{signal:AbortSignal.timeout(1500)}));
    console.log(signal+' · local readiness, built shell, protected credentials, staff sign-in/sign-out and graceful shutdown exit 0.');
  } finally {
    if (processHandle.exitCode===null && processHandle.signalCode===null) processHandle.kill('SIGTERM');
  }
}
