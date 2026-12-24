// K3 Labs / Kuro Code integration. The desktop coding agent installed here was renamed
// from "K3 Labs" to "Kuro Code" by its own updater, so we probe both layouts.
//
// Two paths:
//  1. openK3Labs(): launch/focus the desktop app window.
//  2. runK3Task(prompt): bring it to the foreground, type the prompt into its composer and
//     press Enter (UI automation). The CLI path lives in llm.ts (headless, offline).
import fs from 'node:fs';
import path from 'node:path';
import { launchApp, focusedWindow, typeText, pressKey } from './windows';
import { requestApproval, setAutomationActive } from './approvals';

const PROGRAM_DIR = 'C:\\Program Files\\K3 Labs';
const LOCAL_DIR = path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'K3 Labs');

export interface K3Paths {
  exe: string;
  cli: string;
  process: string;
  installed: boolean;
}

const candidates = (): Array<{ exe: string; process: string }> => [
  { exe: path.join(PROGRAM_DIR, 'Kuro Code.exe'), process: 'Kuro Code' },
  { exe: path.join(PROGRAM_DIR, 'K3 Labs.exe'), process: 'K3 Labs' },
  { exe: path.join(LOCAL_DIR, 'Kuro Code.exe'), process: 'Kuro Code' },
  { exe: path.join(LOCAL_DIR, 'K3 Labs.exe'), process: 'K3 Labs' },
];

let cached: K3Paths | null = null;

export const resolveK3 = (): K3Paths => {
  if (cached) return cached;
  for (const c of candidates()) {
    try {
      if (fs.existsSync(c.exe)) {
        cached = { exe: c.exe, cli: path.join(path.dirname(c.exe), 'resources', 'app.asar', 'electron', 'cli.js'), process: c.process, installed: true };
        return cached;
      }
    } catch { /* keep probing */ }
  }
  const fallback = candidates()[0];
  cached = { exe: fallback.exe, cli: path.join(PROGRAM_DIR, 'resources', 'app.asar', 'electron', 'cli.js'), process: fallback.process, installed: false };
  return cached;
};

export const isK3Installed = () => resolveK3().installed;

const sameApp = (a: string, b: string) => a.toLowerCase().replace(/[\s_-]/g, '') === b.toLowerCase().replace(/[\s_-]/g, '');

export const openK3Labs = async (): Promise<{ ok: boolean; detail: string }> => {
  const k3 = resolveK3();
  if (!k3.installed) return { ok: false, detail: `Kuro Code (K3 Labs) not found at ${k3.exe}` };
  const fw = await focusedWindow();
  if (sameApp(fw.app, k3.process) || sameApp(fw.app, 'K3 Labs')) {
    return { ok: true, detail: 'Coding agent is already in the foreground' };
  }
  await launchApp(k3.exe);
  await new Promise((r) => setTimeout(r, 2500));
  const fw2 = await focusedWindow();
  return { ok: true, detail: `Coding agent launched (foreground now: ${fw2.app})` };
};

// Type a prompt into the coding agent's composer.
export const runK3Task = async (prompt: string): Promise<{ ok: boolean; detail: string }> => {
  const k3 = resolveK3();
  const open = await openK3Labs();
  if (!open.ok) return open;
  await new Promise((r) => setTimeout(r, 1200));

  const fw = await focusedWindow();
  const focused = [k3.process, 'K3 Labs', 'Kuro Code'].some((n) => sameApp(fw.app, n));
  if (!focused) return { ok: false, detail: `Coding agent window did not take focus (foreground: ${fw.app || fw.title})` };

  const ok = await requestApproval({
    kind: 'os-click',
    title: 'Run task in coding agent',
    detail: `Jarvis will type this task into ${k3.process}: "${prompt.slice(0, 100)}"`,
    payload: { prompt },
  });
  if (!ok) return { ok: false, detail: 'Denied by user' };

  setAutomationActive(true);
  try {
    await typeText(prompt);
    await new Promise((r) => setTimeout(r, 300));
    await pressKey('enter');
    await new Promise((r) => setTimeout(r, 400));
  } finally {
    setAutomationActive(false);
  }
  return { ok: true, detail: `Task sent to ${k3.process}: "${prompt.slice(0, 80)}"` };
};
