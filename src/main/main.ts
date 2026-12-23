// Jarvis main process: dual-mode windows (full command center + floating pill),
// tray, global hotkeys, and all IPC handlers for the native bridge.
import { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, screen, nativeImage, shell, dialog } from 'electron';
import path from 'node:path';
import { telemetry, focusedWindow, listUiElements, mouseMove, mouseClick, mouseDrag, scroll, typeText, pressKey, launchApp, captureScreenScript, screenshotToDataUrl, openPath } from './windows';
import { initApprovals, resolveApproval, listApprovals, setScreenControlMode, getScreenControlMode, initKillSwitch, notifyEscape, setAutomationActive } from './approvals';
import { runAgent, cancelAgent, TOOLS } from './agent';
import { getConfig, setConfig } from './config';
import { speak, sttTranscribe } from './voice';
import { runRemotion } from './remotion';
import { runShell, deleteFileWithApproval, listDir } from './toolrunner';
import { openK3Labs, runK3Task, isK3Installed } from './k3labs';
import fs from 'node:fs';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
const execAsync = promisify(exec);

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const DEV_URL = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5199';

let fullWin: BrowserWindow | null = null;
let pillWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let mode: 'full' | 'pill' = 'full';

const indexUrl = () => (isDev ? DEV_URL : `file://${path.join(__dirname, '../dist/index.html')}`);

const createFullWindow = () => {
  if (fullWin) { fullWin.show(); fullWin.focus(); return; }
  fullWin = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: '#111522',
    frame: false,
    titleBarStyle: 'hidden',
    roundedCorners: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'bridge.js'), contextIsolation: true, nodeIntegration: false },
  });
  fullWin.loadURL(indexUrl());
  fullWin.once('ready-to-show', () => fullWin?.show());
  fullWin.on('closed', () => { fullWin = null; });
  fullWin.on('minimize', () => { fullWin?.hide(); });
  initKillSwitch(fullWin);
};

const createPillWindow = () => {
  if (pillWin) { pillWin.show(); return; }
  const { workArea } = screen.getPrimaryDisplay();
  pillWin = new BrowserWindow({
    width: 320,
    height: 92,
    x: workArea.x + workArea.width - 340,
    y: workArea.y + 40,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'bridge.js'), contextIsolation: true, nodeIntegration: false },
  });
  pillWin.setAlwaysOnTop(true, 'screen-saver');
  pillWin.loadURL(`${indexUrl()}#pill`);
  pillWin.on('closed', () => { pillWin = null; });
  initKillSwitch(pillWin);
};

const setMode = (next: 'full' | 'pill') => {
  mode = next;
  if (next === 'pill') {
    createPillWindow();
    fullWin?.hide();
  } else {
    createFullWindow();
    pillWin?.hide();
  }
  fullWin?.webContents.send('mode:changed', mode);
  pillWin?.webContents.send('mode:changed', mode);
};

const toggleMode = () => { setMode(mode === 'full' ? 'pill' : 'full'); return mode; };

const createTray = () => {
  // 16x16 teal rounded square as a simple generated icon
  const img = nativeImage.createFromDataURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAUElEQVR4nKWTwQ3AMAhEmekb2TtZsZRNyDZkWYQMJLzuSxf8AQEhouu+74OqllLgvh0AEQEishIZIYSA/1trX9daRIRxHFOtVtZaIjKREEJYb/sAB4XwvJ3nWZ8AAAAASUVORK5CYII=');
  tray = new Tray(img);
  tray.setToolTip('Jarvis');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Command Center', click: () => setMode('full') },
    { label: 'Show Floating Pill', click: () => setMode('pill') },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
  tray.on('click', () => setMode('full'));
};

// ===== global hotkeys =====
const registerHotkeys = () => {
  const ok1 = globalShortcut.register('Alt+Space', () => toggleMode());
  const ok2 = globalShortcut.register('Ctrl+Shift+J', () => toggleMode());
  const ok3 = globalShortcut.register('Alt+Shift+J', () => {
    // push-to-talk: renderer listens for this to start/stop recording
    fullWin?.webContents.send('hotkey', 'push-to-talk');
    pillWin?.webContents.send('hotkey', 'push-to-talk');
  });
  const ok4 = globalShortcut.register('CommandOrControl+Alt+K', () => {
    // emergency kill from anywhere
    notifyEscape(); notifyEscape();
  });
  console.log('[hotkeys]', { ok1, ok2, ok3, ok4 });
};

// ===== telemetry pump =====
let telemetryCache: Awaited<ReturnType<typeof telemetry>> | null = null;
setInterval(() => { void telemetry().then((t) => { telemetryCache = t; fullWin?.webContents.send('telemetry', t); pillWin?.webContents.send('telemetry', t); }); }, 2000);

// ===== ipc handlers =====
const handle = (channel: string, fn: (args: unknown) => unknown) => {
  ipcMain.handle(channel, async (_e, args) => {
    try { return await fn(args); } catch (e) { console.error(`[${channel}]`, e); throw e; }
  });
};

const initIpc = () => {
  handle('mode:get', () => mode);
  handle('mode:set', (a) => setMode((a as { mode: 'full' | 'pill' }).mode));
  handle('mode:toggle', () => toggleMode());
  handle('pill:position', (a) => { const { x, y } = a as { x: number; y: number }; pillWin?.setPosition(Math.round(x), Math.round(y)); });
  handle('window:minimizeToTray', () => { fullWin?.hide(); });
  handle('app:quit', () => app.quit());
  handle('window:focused', () => focusedWindow());
  handle('telemetry:get', () => telemetryCache ?? telemetry());

  handle('screen:capture', async (a) => {
    const { ps } = await import('./windows');
    const region = (a as { region?: { x: number; y: number; w: number; h: number } } | undefined)?.region;
    const r = await ps(captureScreenScript(region));
    return { dataUrl: screenshotToDataUrl(r.stdout) };
  });
  handle('screen:captureWindow', async () => {
    const { ps } = await import('./windows');
    const fw = await focusedWindow();
    const r = await ps(captureScreenScript());
    return { dataUrl: screenshotToDataUrl(r.stdout), title: fw.title, app: fw.app };
  });
  handle('uia:list', () => listUiElements());
  handle('mouse:move', (a) => { const { x, y } = a as { x: number; y: number }; return mouseMove(x, y); });
  handle('mouse:click', async (a) => {
    const { button, double, x, y } = a as { button: 'left' | 'right'; double?: boolean; x?: number; y?: number };
    if (getScreenControlMode() === 'ask') {
      const ok = await import('./approvals').then((m) => m.requestApproval({ kind: 'os-click', title: `Mouse ${double ? 'double ' : ''}${button} click`, detail: x != null ? `at (${x}, ${y})` : 'at current position', payload: a as Record<string, unknown> }));
      if (!ok) return;
    }
    setAutomationActive(true);
    await mouseClick(button, double, x, y);
    setAutomationActive(false);
  });
  handle('mouse:drag', (a) => { const d = a as { fromX: number; fromY: number; toX: number; toY: number }; return mouseDrag(d.fromX, d.fromY, d.toX, d.toY); });
  handle('scroll', (a) => scroll((a as { amount: number }).amount));
  handle('kb:type', (a) => typeText((a as { text: string }).text));
  handle('kb:press', (a) => { const { key, mods } = a as { key: string; mods?: string[] }; return pressKey(key, mods); });
  handle('app:launch', (a) => launchApp((a as { target: string }).target));
  handle('screencontrol:set', (a) => setScreenControlMode((a as 'off' | 'ask' | 'auto')));
  handle('screencontrol:get', () => ({ mode: getScreenControlMode(), killArmed: false }));
  handle('killswitch:arm', () => { notifyEscape(); notifyEscape(); });

  handle('approvals:list', () => listApprovals());
  handle('approvals:resolve', (a) => { const { id, allow } = a as { id: string; allow: boolean }; resolveApproval(id, allow); });

  handle('shell:run', (a) => { const { cmd } = a as { cmd: string }; return runShell(cmd); });
  handle('fs:listDir', (a) => listDir((a as { path: string }).path));
  handle('fs:delete', async (a) => { const ok = await deleteFileWithApproval((a as { path: string }).path); return { ok }; });
  handle('shell:openPath', (a) => openPath((a as { path: string }).path));

  handle('agent:getConfig', () => getConfig().agent);
  handle('agent:setConfig', (a) => setConfig({ agent: a as never }).agent);
  handle('agent:run', (a) => { const { prompt, imageDataUrl } = a as { prompt: string; imageDataUrl?: string }; if (!fullWin) return; return runAgent(prompt, imageDataUrl, fullWin); });
  handle('agent:cancel', () => cancelAgent());

  handle('voice:getConfig', () => getConfig().voice);
  handle('voice:setConfig', (a) => setConfig({ voice: a as never }).voice);
  handle('voice:stt', (a) => sttTranscribe((a as { wavDataUrl: string }).wavDataUrl));
  handle('voice:tts', (a) => speak((a as { text: string }).text));
  handle('voice:ttsStop', () => { execAsync('taskkill /f /im powershell.exe').catch(() => {}); });

  handle('remotion:run', (a) => runRemotion(a as { prompt: string; format: 'youtube' | 'shorts'; outName: string }));
  handle('app:versions', () => ({ app: app.getVersion(), electron: process.versions.electron, node: process.versions.node, chrome: process.versions.chrome }));

  // K3 Labs: the default coding agent
  handle('k3:open', () => openK3Labs());
  handle('k3:runTask', (a) => runK3Task((a as { prompt: string }).prompt));
  handle('k3:status', () => ({ installed: isK3Installed(), path: 'C:\\Program Files\\K3 Labs\\K3 Labs.exe' }));
};

// ===== single instance + lifecycle =====
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => setMode('full'));

app.whenReady().then(() => {
  createFullWindow();
  createTray();
  initIpc();
  registerHotkeys();
  initApprovals(fullWin!);
});

app.on('window-all-closed', () => { /* keep running in tray */ });
app.on('before-quit', () => globalShortcut.unregisterAll());
