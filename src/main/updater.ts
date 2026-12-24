// In-app updater: checks the GitHub release feed, downloads the new NSIS installer to
// %TEMP%, launches it silently and quits so the installer can replace the binaries.
import { app, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const RELEASES_API = 'https://api.github.com/repos/amahm19/habibi-jarvis/releases/latest';
const RELEASES_PAGE = 'https://github.com/amahm19/habibi-jarvis/releases/latest';

export interface UpdateInfo {
  status: 'idle' | 'checking' | 'available' | 'up-to-date' | 'downloading' | 'ready' | 'error' | 'installing';
  current: string;
  latest: string;
  notes: string;
  assetName: string;
  assetUrl: string;
  htmlUrl: string;
  progress: number;
  message: string;
}

let state: UpdateInfo = { status: 'idle', current: app.getVersion(), latest: '', notes: '', assetName: '', assetUrl: '', htmlUrl: RELEASES_PAGE, progress: 0, message: '' };
let releaseUrl = RELEASES_PAGE;
let notify: ((s: UpdateInfo) => void) | null = null;

export const setUpdaterNotifier = (cb: (s: UpdateInfo) => void) => { notify = cb; };

const set = (patch: Partial<UpdateInfo>) => {
  state = { ...state, ...patch };
  notify?.(state);
  return state;
};

const parseVer = (v: string) => v.replace(/^v/i, '').split('-')[0].split('.').map((n) => Number(n) || 0);

export const isNewer = (latest: string, current: string): boolean => {
  const a = parseVer(latest), b = parseVer(current);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) > (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return false;
  }
  return false;
};

export const checkForUpdate = async (): Promise<UpdateInfo> => {
  set({ status: 'checking', current: app.getVersion(), message: 'Checking GitHub releases…', progress: 0 });
  try {
    const res = await fetch(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `Jarvis/${app.getVersion()}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`GitHub answered HTTP ${res.status}`);
    const json = await res.json() as { tag_name?: string; name?: string; body?: string; html_url?: string; draft?: boolean; prerelease?: boolean; assets?: Array<{ name: string; browser_download_url: string }> };
    if (json.draft) throw new Error('Latest release is a draft');
    const latest = (json.tag_name ?? json.name ?? '').replace(/^v/i, '');
    const setup = (json.assets ?? []).find((a) => /^Jarvis-Setup-.*\.exe$/i.test(a.name));
    releaseUrl = json.html_url ?? RELEASES_PAGE;
    if (!latest) return set({ status: 'error', message: 'Release feed returned no version tag.' });
    if (!isNewer(latest, app.getVersion())) {
      return set({ status: 'up-to-date', latest, message: `You're on the latest version (v${app.getVersion()}).` });
    }
    if (!setup) return set({ status: 'error', latest, htmlUrl: releaseUrl, message: `v${latest} is out but no installer asset was found on the release. Open the release page.` });
    return set({
      status: 'available', latest, notes: json.body ?? '', assetName: setup.name, assetUrl: setup.browser_download_url,
      htmlUrl: releaseUrl, message: `v${latest} is available — click Update to install.`,
    });
  } catch (e) {
    return set({ status: 'error', message: `Update check failed: ${String(e instanceof Error ? e.message : e)}` });
  }
};

export const downloadAndInstallUpdate = async (): Promise<UpdateInfo> => {
  if (state.status !== 'available' && state.status !== 'error' && state.status !== 'up-to-date') return state;
  if (!state.assetUrl) {
    const re = await checkForUpdate();
    if (re.status !== 'available') return re;
  }
  const target = path.join(os.tmpdir(), state.assetName || `Jarvis-Setup-${state.latest}.exe`);
  set({ status: 'downloading', progress: 0, message: `Downloading ${state.assetName}…` });
  try {
    const res = await fetch(state.assetUrl, { headers: { 'User-Agent': `Jarvis/${app.getVersion()}` }, signal: AbortSignal.timeout(10 * 60 * 1000) });
    if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status})`);
    const total = Number(res.headers.get('content-length') ?? 0);
    const out = fs.createWriteStream(target);
    const reader = res.body.getReader();
    let received = 0;
    let lastTick = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        out.write(Buffer.from(value));
        received += value.length;
        const now = Date.now();
        if (now - lastTick > 250) {
          lastTick = now;
          const pct = total > 0 ? Math.round((received / total) * 100) : 0;
          set({ progress: pct, message: total > 0 ? `Downloading update… ${pct}% (${(received / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB)` : `Downloading update… ${(received / 1e6).toFixed(1)} MB` });
        }
      }
    }
    await new Promise<void>((resolve, reject) => { out.end(() => resolve()); out.on('error', reject); });
    if (received < 1024 * 1024) throw new Error('Downloaded file is unexpectedly small.');
    set({ status: 'ready', progress: 100, message: `Downloaded. Installing v${state.latest}…` });
    // Launch the NSIS installer silently; --force-run lets it close/relaunch Jarvis itself.
    const child = spawn(target, ['/S', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    set({ status: 'installing', message: `Installer launched. Jarvis will restart on v${state.latest}.` });
    setTimeout(() => { app.quit(); }, 1200);
    return state;
  } catch (e) {
    set({ status: 'error', message: `Update failed: ${String(e instanceof Error ? e.message : e)}` });
    return state;
  }
};

export const openReleasesPage = () => shell.openExternal(releaseUrl);
export const getUpdaterState = () => state;
