// Smoke-test the provider layer in plain Node (no Electron): replicate llm.ts logic paths.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };

// 1. Ollama health (expect failure with clear code, Ollama not installed)
const ollama = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(2000) }).then((r) => r.json()).catch((e) => ({ error: e?.cause?.code ?? e?.message }));
ok('ollama-health-fails-cleanly', Boolean(ollama.error), JSON.stringify(ollama).slice(0, 80));

// 2. Kuro CLI detection
const exe = 'C:\\Program Files\\K3 Labs\\Kuro Code.exe';
const cli = 'C:\\Program Files\\K3 Labs\\resources\\app.asar\\electron\\cli.js';
ok('kuro-exe-exists', fs.existsSync(exe), exe);
// (cli.js existence is asserted against the asar archive below — kuro-cli-in-asar)

// 2b. cli.js is inside the .asar archive (Node fs cannot stat inside it; Electron resolves it)
{
  const fd = fs.openSync(String.raw`C:\Program Files\K3 Labs\resources\app.asar`, 'r');
  const lenBuf = Buffer.alloc(16);
  fs.readSync(fd, lenBuf, 0, 16, 0);
  const jsonLen = lenBuf.readUInt32LE(4);
  const json = Buffer.alloc(jsonLen);
  fs.readSync(fd, json, 0, jsonLen, 12);
  fs.closeSync(fd);
  const text = json.toString('utf8');
  const start = text.indexOf('{');
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  const electronFiles = JSON.parse(text.slice(start, end)).files?.electron?.files ?? {};
  ok('kuro-cli-in-asar', Boolean(electronFiles['cli.js']), electronFiles['cli.js'] ? `size=${electronFiles['cli.js'].size}` : 'missing');
}

const cliResult = await new Promise((resolve) => {
  const child = spawn(exe, [cli, '-p', 'Reply with exactly: OK', '--output-format', 'json', '--no-save', '--max-turns', '1'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let stdout = '', stderr = '';
  const timer = setTimeout(() => { try { child.kill(); } catch {} }, 60000);
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  child.stdin.end();
  child.on('error', (e) => { clearTimeout(timer); resolve({ error: String(e) }); });
  child.on('close', () => { clearTimeout(timer); resolve({ stdout, stderr }); });
});
let parsed = null;
for (const line of (cliResult.stdout || '').split(/\r?\n/)) {
  try { const j = JSON.parse(line); if (j && (j.type === 'result' || 'result' in j)) parsed = j; } catch {}
}
ok('kuro-cli-json-result', Boolean(parsed), parsed ? `isError=${parsed.isError} stopReason=${parsed.stopReason}` : (cliResult.error || cliResult.stderr?.slice(0, 120)));
ok('kuro-cli-error-message-actionable', /API key/i.test(parsed?.error ?? ''), parsed?.error?.slice(0, 120));

// 4. Updater feed reachable (retry: network can be slow)
let rel = null;
for (let i = 0; i < 3 && !rel; i++) {
  rel = await fetch('https://api.github.com/repos/amahm19/habibi-jarvis/releases/latest', { headers: { 'User-Agent': 'Jarvis-smoke' }, signal: AbortSignal.timeout(20000) }).then((r) => r.json()).catch(() => null);
}
ok('github-release-feed', Boolean(rel?.tag_name), `${rel?.tag_name ?? 'unreachable'} assets=${(rel?.assets ?? []).length}`);

// 5. Config path is writable & restored byte-identical
const cfgPath = path.join(process.env.APPDATA, 'jarvis', 'jarvis-config.json');
const prev = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : '';
try {
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify({ agent: { provider: 'ollama' } }));
  const read = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  ok('config-write', read.agent.provider === 'ollama');
} finally {
  fs.writeFileSync(cfgPath, prev);
}
ok('config-restored', fs.readFileSync(cfgPath, 'utf8') === prev);

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} smoke checks passed`);
process.exit(results.every((r) => r.pass) ? 0 : 1);
