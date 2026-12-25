// Create release v0.1.1 and upload both installers (GitHub REST, gcm token).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REPO = 'amahm19/habibi-jarvis';
const TAG = 'v0.1.1';

const getToken = () => {
  const out = execSync('git credential-manager get', { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' });
  const line = out.split(/\r?\n/).find((l) => l.startsWith('password='));
  if (!line) throw new Error('no token from credential manager');
  return line.slice('password='.length).trim();
};
const TOKEN = getToken();
const api = (pathName, opts = {}) => fetch(`https://api.github.com${pathName}`, {
  ...opts,
  headers: {
    Authorization: `Bearer ${TOKEN}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'jarvis-release-script',
    ...(opts.body && !opts.headers?.['Content-Type'] ? { 'Content-Type': 'application/json' } : {}),
    ...(opts.headers ?? {}),
  },
});

// 1. create the release (retry on 422 already_exists by fetching the existing one)
let release = null;
const body = {
  tag_name: TAG,
  target_commitish: 'main',
  name: 'Jarvis v0.1.1 — Providers, Voice, Orb Colors, In-App Updates',
  body: [
    '## What\'s new',
    '',
    '**Provider & connection settings** — Ollama (auto model detection), K3/Kuro CLI (spawned natively, works without an HTTP server), or any OpenAI-compatible endpoint. All model traffic runs in the Electron main process, so no more CORS `fetch failed`. The top-HUD pill shows live connection health with one-click fixes (start Ollama / switch to K3 CLI / open settings).',
    '',
    '**Microphone fixed** — media permissions are granted in the packaged app, an input-device picker lives in Settings, and speech is captured as native 16 kHz WAV and transcribed locally with faster-whisper (large-v3-turbo). No browser speech APIs.',
    '',
    '**Voice vs Chat modes** — Voice: large orb, live captions, automatic TTS with interrupt. Chat: full conversation stream with tool-call stepper and per-message read-aloud. Toggle pill in the header.',
    '',
    '**Orb color customizer** — five presets (Slate Navy, Arc Cyan, Emerald Matrix, Solar Amber, Violet Pulse) plus two custom pickers, applied live to all six orbs and the floating pill.',
    '',
    '**Floating pill fixes** — the app now keeps its taskbar icon while pill mode is active, and an always-visible expand button (plus double-click or Alt+Space) restores the previous window size and position.',
    '',
    '**In-app updates** — Settings > Updates checks GitHub releases, downloads the new installer and launches it.',
    '',
    '## Install',
    'Download `Jarvis-Setup-0.1.1.exe` and run it (or the portable exe, no install). Existing v0.1.0 installs can update in-app from Settings > Updates, or just run the new setup over the old one.',
  ].join('\n'),
  draft: false,
  prerelease: false,
};
for (let attempt = 0; attempt < 4 && !release; attempt++) {
  try {
    const res = await api(`/repos/${REPO}/releases`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    const json = await res.json().catch(() => ({}));
    if (res.status === 201) release = json;
    else if (res.status === 422) {
      console.log('release exists, fetching it');
      const list = await api(`/repos/${REPO}/releases`).then((r) => r.json());
      release = list.find((r) => r.tag_name === TAG);
      if (release) break;
    } else {
      console.error('create failed', res.status, JSON.stringify(json).slice(0, 300));
    }
  } catch (e) {
    console.error('create attempt', attempt, 'network error:', e?.cause?.code ?? e?.message);
  }
  await new Promise((r) => setTimeout(r, 4000));
}
if (!release) { console.error('could not create or find release'); process.exit(1); }
console.log('release id:', release.id, 'upload_url:', release.upload_url.split('{')[0]);

// 2. upload assets (skip ones already present with same name+size)
const assets = [
  path.resolve('release/Jarvis-Setup-0.1.1.exe'),
  path.resolve('release/Jarvis-Portable-0.1.1.exe'),
];
for (const file of assets) {
  const name = path.basename(file);
  const size = fs.statSync(file).size;
  const existing = (release.assets ?? []).find((a) => a.name === name);
  if (existing && existing.size === size) { console.log(`skip ${name} (already uploaded, ${size} bytes)`); continue; }
  if (existing) {
    const del = await api(`/repos/${REPO}/releases/assets/${existing.id}`, { method: 'DELETE' });
    console.log(`deleted stale ${name}: ${del.status}`);
  }
  console.log(`uploading ${name} (${(size / 1e6).toFixed(1)} MB)...`);
  const t0 = Date.now();
  let up = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      up = await fetch(`https://uploads.github.com/repos/${REPO}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${TOKEN}`,
          'Content-Type': 'application/octet-stream',
          'User-Agent': 'jarvis-release-script',
          'Content-Length': String(size),
        },
        body: fs.readFileSync(file),
        signal: AbortSignal.timeout(600000),
      });
      if (up.status === 201) break;
      console.log(`  attempt ${attempt}: status ${up.status}`);
    } catch (e) {
      console.log(`  attempt ${attempt} network error: ${e?.cause?.code ?? e?.message}`);
      // check whether the asset actually landed despite the error
      const check = await api(`/repos/${REPO}/releases/${release.id}/assets`).then((r) => r.json()).catch(() => []);
      const landed = Array.isArray(check) && check.find((a) => a.name === name && a.size === size);
      if (landed) { up = { status: 201, json: async () => landed }; break; }
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  if (!up) { console.error(`${name}: upload failed after retries`); process.exitCode = 1; continue; }
  const j = await up.json().catch(() => ({}));
  console.log(`  -> ${up.status} ${j.name ?? JSON.stringify(j).slice(0, 200)} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  if (up.status !== 201) process.exitCode = 1;
}
console.log('done');
