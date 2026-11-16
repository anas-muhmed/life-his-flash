import { startLocal } from './local-runtime.mjs';
const run = await startLocal({persistent:true,httpPort:Number(process.env.PORT ?? 4173),logger:true});
console.log('LIFE HIS synthetic Slice 1 available at ' + run.url);
console.log('Read the generated staff credentials locally from ' + run.credentialsPath);
for (const signal of ['SIGINT','SIGTERM']) {
  process.once(signal, () => { void run.stop().catch(() => { process.exitCode=1; }); });
}
