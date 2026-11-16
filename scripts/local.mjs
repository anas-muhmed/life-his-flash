import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Isolate the PostgreSQL wrapper's signal hooks so HTTP drains before DB shutdown.
const worker = fork(fileURLToPath(new URL('./local-worker.mjs', import.meta.url)), {
  detached: process.platform !== 'win32',
  stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
});
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  if (worker.connected) worker.send('lifehis:drain', error => {
    if (error && worker.connected) console.error('Local shutdown request could not be sent.');
  });
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
worker.once('error', () => {
  process.exitCode = 1;
  console.error('The local PostgreSQL/API worker could not start.');
});
worker.once('exit', code => { process.exitCode = code ?? 1; });
