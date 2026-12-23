// Dev runner: builds main+preload, starts vite, then launches electron against it.
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const isWin = process.platform === 'win32';

const esbuild = spawn(isWin ? 'npx.cmd' : 'npx', ['esbuild', 'src/main/main.ts', 'src/main/bridge.ts', '--bundle', '--platform=node', '--format=cjs', '--target=node20', '--outdir=dist-electron', '--external:electron', '--watch'], { stdio: 'inherit', shell: false });

const vite = await createServer({ configFile: 'vite.config.ts', server: { port: 5199, strictPort: true } });
await vite.listen();
console.log('[dev] vite on http://localhost:5199');

let electronProc = null;
const startElectron = () => {
  if (electronProc) return;
  electronProc = spawn(isWin ? 'npx.cmd' : 'npx', ['electron', '.'], { stdio: 'inherit', shell: false, env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5199' } });
  electronProc.on('exit', () => { electronProc = null; });
};

setTimeout(startElectron, 2500);

const cleanup = () => {
  esbuild.kill(); vite.close(); if (electronProc) electronProc.kill();
  process.exit(0);
};
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
