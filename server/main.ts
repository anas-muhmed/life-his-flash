import { resolve } from 'node:path';
import { makeApp } from './app.js';

const env = process.env;
const host = env.HOST ?? '127.0.0.1';
const databaseUrl = env.DATABASE_URL;
if (env.HIS_SYNTHETIC_ONLY !== '1' || !databaseUrl) {
  throw new Error('Slice 1 requires synthetic-only mode and a local database.');
}
const local = ['127.0.0.1', 'localhost', '[::1]', '::1'];
if (!local.includes(host) || !local.includes(new URL(databaseUrl).hostname)) {
  throw new Error('Slice 1 requires loopback HTTP and PostgreSQL.');
}
if (new URL(databaseUrl).username !== 'lifehis_app') {
  throw new Error('Run the server with the provisioned application role.');
}
const app = await makeApp({
  databaseUrl, poolMax: Number(env.PG_POOL_MAX ?? 10), staticPath: resolve('web/dist'),
  secureCookies: env.HIS_SECURE_COOKIES === '1', timing: env.HIS_SERVER_TIMING === '1',
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void app.close(); });
}
await app.listen({ host, port: Number(env.PORT ?? 4173) });
