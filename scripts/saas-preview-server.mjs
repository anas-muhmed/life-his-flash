import { once } from 'node:events';
import { resolve } from 'node:path';
import { makeApp } from '../dist/server/app.js';

if(!process.connected) throw new Error('Start this process through the synthetic SaaS launcher.');
const [config]=await once(process,'message');
const {tenancy,company,localDemoAliases}=config.company?config:{tenancy:config,company:undefined};
const port=company?(config.financeReview===true?4183:4182):4179;
const app=await makeApp({tenancy,company,localDemoAliases,staticPath:resolve('web/dist'),logger:false});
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
    const url=await app.listen({host:'127.0.0.1',port});
    if(process.connected) process.send(url);
  } catch {
    await stop();
    throw new Error('Synthetic SaaS preview could not start on local port '+port+'.');
  }
} else await stop();
