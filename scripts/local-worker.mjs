import { startLocal } from './local-runtime.mjs';

const ready = startLocal({ persistent: true, httpPort: Number(process.env.PORT ?? 4173), logger: true });
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  try {
    const local = await ready;
    await local.stop();
    console.log('Local API pool and PostgreSQL stopped.');
  } catch {
    process.exitCode = 1;
    console.error('Local shutdown failed.');
  } finally {
    if (process.connected) process.disconnect();
  }
}
process.on('message', message => { if (message === 'lifehis:drain') void shutdown(); });
process.once('disconnect', () => { void shutdown(); });

try {
  const local = await ready;
  if (!closing) {
    console.log('LIFE HIS synthetic Slice 1 available at ' + local.url);
    console.log('Read the generated staff credentials locally from ' + local.credentialsPath);
  }
} catch {
  process.exitCode = 1;
  console.error('Local startup failed. Check the selected port and workspace database.');
  if (process.connected) process.disconnect();
}
