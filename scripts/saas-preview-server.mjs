import { once } from 'node:events';
import { resolve } from 'node:path';
import { makeApp } from '../dist/server/app.js';

if(!process.connected) throw new Error('Start this process through the synthetic SaaS launcher.');
const [tenancy]=await once(process,'message');
const app=await makeApp({tenancy,staticPath:resolve('web/dist'),logger:false});
let closing=false;
async function stop() {
  if(closing) return;
  closing=true;
  await app.close();
  if(process.connected) process.disconnect();
}
process.once('disconnect',stop);
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
if(process.connected) {
  try {
    const url=await app.listen({host:'127.0.0.1',port:4179});
    if(process.connected) process.send(url);
  } catch {
    await stop();
    throw new Error('Synthetic SaaS preview could not start on local port 4179.');
  }
} else await stop();
