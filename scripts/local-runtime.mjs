import net from 'node:net';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { makeApp } from '../dist/server/app.js';
import { prepare, staffFixtures } from './prepare-db.mjs';

const parent = resolve('../work/lifehis-slice1');
const randomSecret = () => randomBytes(24).toString('base64url');
async function freePort() {
  const socket = net.createServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function readOrCreateSecrets(dir) {
  const path = resolve(dir, 'credentials.json');
  const generated = {
    bootstrap: randomSecret(), runtime: randomSecret(),
    staff: Object.fromEntries(staffFixtures.map(([alias]) => [alias + '@lifehis.test', randomSecret()])),
  };
  await writeFile(path, JSON.stringify(generated, null, 2), { mode: 0o600, flag: 'wx' }).catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
  const saved = JSON.parse(await readFile(path, 'utf8'));
  if (Object.keys(generated.staff).some(login => !saved.staff[login])) {
    const merged = {...saved,staff:{...generated.staff,...saved.staff}};
    const temporary = resolve(dir, 'credentials-' + randomSecret() + '.json');
    await writeFile(temporary, JSON.stringify(merged,null,2), {mode:0o600,flag:'wx'});
    await rename(temporary,path);
    return {path,...merged};
  }
  return {path,...saved};
}

export async function startLocal({ persistent = false, httpPort = 0, timing = false, logger = false } = {}) {
  const profile = process.env.HIS_LOCAL_PROFILE ?? 'local';
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(profile)) throw new Error('Invalid HIS_LOCAL_PROFILE.');
  if (persistent && (['batch1-dev','milestone-review'].includes(profile) || [4177,4178].includes(httpPort))) {
    throw new Error('Use the approved review worktree for the existing preview.');
  }
  await mkdir(parent,{recursive:true,mode:0o700});
  const dir = persistent ? resolve(parent, profile) : await mkdtemp(resolve(parent, 'run-'));
  await mkdir(dir, {recursive:true,mode:0o700});
  const credentials = await readOrCreateSecrets(dir);
  const dataDir=resolve(dir, 'data');
  const port = await freePort();
  const database = new EmbeddedPostgres({
    databaseDir: dataDir, port, user: 'postgres', password: credentials.bootstrap,
    persistent: true, authMethod: 'scram-sha-256', autoRehydrateSymlinks: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C.UTF-8'],
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories=', '-c', 'max_connections=40',
      '-c','shared_buffers=128MB'],
    onLog: () => {}, onError: () => {},
  });
  let started = false;
  let admin;
  let app;
  const stop = async () => {
    try {
      await app?.close();
    } finally {
      try { await admin?.end(); } finally {
        try { if (started) await database.stop(); } finally {
          if (!persistent) await rm(dir, {recursive:true,force:true});
        }
      }
    }
  };
  try {
    const hasCluster = await readFile(resolve(dataDir, 'PG_VERSION'), 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!hasCluster) await database.initialise();
    await database.start();
    started = true;
    const endpoint = '@127.0.0.1:' + port + '/postgres';
    const bootstrap = 'postgresql://postgres:' + credentials.bootstrap + endpoint;
    const runtime = 'postgresql://lifehis_app:' + credentials.runtime + endpoint;
    await prepare(bootstrap, runtime, credentials.staff, !persistent || ['frontend-parity','department-demo'].includes(profile));
    admin = new pg.Client({connectionString:bootstrap});
    admin.on('error', () => app?.log.warn('Local bootstrap connection closed'));
    await admin.connect();
    app = await makeApp({databaseUrl:runtime, staticPath:resolve('web/dist'), timing, logger});
    const url = await app.listen({host:'127.0.0.1',port:httpPort});
    return { url, app, stop, admin, staff:credentials.staff, credentialsPath:credentials.path, dataDir, runtime };
  } catch (error) {
    await stop();
    throw error;
  }
}

export async function signIn(url, staff, alias) {
  const login = alias + '@lifehis.test';
  const response = await fetch(url + '/api/v1/auth/sign-in', {
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({login,password:staff[login]}),
  });
  if (!response.ok) throw new Error('Synthetic sign-in failed with HTTP ' + response.status);
  return response.headers.getSetCookie()[0].split(';')[0];
}
