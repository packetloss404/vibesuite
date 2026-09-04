import { spawn } from 'node:child_process';
import { buildFrontend } from './build.mjs';

const builder = await buildFrontend({ watch: true });
const server = spawn(process.execPath, ['--watch', 'server/index.mjs'], { stdio: 'inherit', windowsHide: true });
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server.kill();
  await builder.dispose();
}
process.once('SIGINT', stop); process.once('SIGTERM', stop);
server.once('exit', async (code) => { await stop(); process.exitCode = code || 0; });
