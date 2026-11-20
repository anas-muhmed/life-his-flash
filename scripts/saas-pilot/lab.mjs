import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { staffFixtures } from '../prepare-db.mjs';
import { makeProvisioner } from './provision.mjs';

const secret=()=>randomBytes(24).toString('base64url');
const passwordMap=()=>Object.fromEntries(staffFixtures.map(([alias])=>[alias+'@lifehis.test',secret()]));

export function fixture(letter) {
  assert.match(letter,/^[ab]$/);
  return { id:'a0000000-0000-4000-8000-00000000000'+(letter==='a'?1:2),
    slug:letter,database:'pilot_hospital_'+letter,principal:'pilot_runtime_'+letter,secret:secret(),
    hospitalName:'Hospital '+letter.toUpperCase(), staffPasswords:passwordMap() };
}

export async function startLab({directory:profile}={}) {
  const directory=profile??await mkdtemp(join(tmpdir(),'lifehis-saas-pilot-'));
  if(profile) {
    await mkdir(directory,{mode:0o700,recursive:true});
    assert.equal(await realpath(directory),directory,'Expected a private canonical synthetic workspace.');
  }
  const dataDir=join(directory,'postgres');
  const port=await new Promise((resolve,reject)=>{
    const listener=net.createServer().once('error',reject).listen(0,'127.0.0.1',()=>{
      const port=listener.address().port;
      listener.close(error=>error?reject(error):resolve(port));
    });
  });
  let rootPassword=secret();
  if(profile) {
    const path=join(directory,'bootstrap-secret');
    await writeFile(path,rootPassword,{flag:'wx',mode:0o600}).catch(error=>{
      if(error.code!=='EEXIST') throw error;
    });
    rootPassword=await readFile(path,'utf8');
    assert.match(rootPassword,/^[A-Za-z0-9_-]{32}$/);
  }
  const endpoint={host:'127.0.0.1',port};
  const cluster=new EmbeddedPostgres({
    databaseDir:dataDir,port,user:'postgres',password:rootPassword,persistent:true,authMethod:'scram-sha-256',
    autoRehydrateSymlinks:true,initdbFlags:['--encoding=UTF8','--locale=C.UTF-8'],
    postgresFlags:['-c','listen_addresses=127.0.0.1','-c','unix_socket_directories=',
      '-c','max_connections=40','-c','shared_buffers=128MB'],
    onLog:()=>{},onError:()=>{},
  });
  const open=new Set();
  let started=false;
  const stop=async()=>{
    await Promise.allSettled([...open].map(client=>client.end()));
    if(started) await cluster.stop();
    if(!profile) await rm(directory,{recursive:true,force:true});
  };
  const connect=async (database,credentials={user:'postgres',password:rootPassword})=>{
    const client=new pg.Client({...endpoint,database,...credentials,connectionTimeoutMillis:3000});
    try { await client.connect(); } catch(error) { await client.end(); throw error; }
    open.add(client);
    client.once('end',()=>open.delete(client));
    return client;
  };
  const connectionString=(database,login,password)=>{
    const url=new URL('postgresql://127.0.0.1');
    url.port=String(port);
    url.username=login;
    url.password=password;
    url.pathname='/'+database;
    return url.href;
  };
  try {
    const initialized=profile && await readFile(join(dataDir,'PG_VERSION'),'utf8').catch(error=>{
      if(error.code!=='ENOENT') throw error;
      return null;
    });
    if(!initialized) await cluster.initialise();
    await cluster.start();
    started=true;
    const admin=await connect('postgres');
    const verify=async()=>{
      const {rows:[row]}=await admin.query("SELECT current_setting('data_directory') AS path,current_database() AS database");
      assert.deepEqual(row,{path:dataDir,database:'postgres'},'Expected a disposable pilot cluster.');
    };
    await verify();
    await admin.query(`REVOKE ALL ON DATABASE postgres, template1, template0 FROM PUBLIC;
      DO $$BEGIN
        IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='his_runtime') THEN CREATE ROLE his_runtime NOLOGIN; END IF;
      END$$`);
    const lab={directory,endpoint,admin,connect,connectionString,verify,stop,
      backupEnv:()=>({...Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('PG'))),
        PGHOST:endpoint.host,PGPORT:String(port),PGUSER:'postgres',PGPASSWORD:rootPassword,PGDATABASE:'postgres'})};
    return {...lab,provision:makeProvisioner(lab)};
  } catch(error) {await stop();throw error;}
}
