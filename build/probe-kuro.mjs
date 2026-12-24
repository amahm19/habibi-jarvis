import { spawnSync } from 'node:child_process';
const exe = 'C:\\Program Files\\K3 Labs\\Kuro Code.exe';
const cli = 'C:\\Program Files\\K3 Labs\\resources\\app.asar\\electron\\cli.js';
const args = [cli, '-p', 'Reply with exactly: OK', '--output-format', 'json', '--no-save', '--max-turns', '1'];
const r = spawnSync(exe, args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, input: '', encoding: 'utf8', timeout: 45000, windowsHide: true });
console.log('status', r.status, 'err', r.error && r.error.message);
console.log('OUT:', (r.stdout || '').slice(0, 1500));
console.log('ERR:', (r.stderr || '').slice(0, 600));
