// K3 Labs integration: route coding tasks and "open this app" requests to K3 Labs,
// the desktop coding agent installed on this machine (C:\Program Files\K3 Labs).
//
// Two paths:
//  1. openK3Labs(): launch/focus the K3 Labs app window.
//  2. runK3Task(prompt): bring K3 Labs to the foreground, type the prompt into its
//     composer and press Enter, so the task runs in the real K3 Labs session the user
//     already has open. This is the "default coding agent" behavior.
import { launchApp, focusedWindow, typeText, pressKey, mouseClick, listUiElements } from './windows';
import { requestApproval, setAutomationActive } from './approvals';

const K3_EXE = 'C:\\Program Files\\K3 Labs\\K3 Labs.exe';
const K3_PROCESS = 'K3 Labs';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const isK3Installed = () => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('node:fs').existsSync(K3_EXE);
  } catch {
    return false;
  }
};

export const openK3Labs = async (): Promise<{ ok: boolean; detail: string }> => {
  const fw = await focusedWindow();
  if (fw.app.toLowerCase().replace(/\s/g, '') === K3_PROCESS.toLowerCase().replace(/\s/g, '')) {
    return { ok: true, detail: 'K3 Labs is already in the foreground' };
  }
  await launchApp(K3_EXE);
  await sleep(2500);
  const fw2 = await focusedWindow();
  return { ok: true, detail: `K3 Labs launched (foreground now: ${fw2.app})` };
};

// Type a prompt into K3 Labs' composer. K3 Labs' input is a plain textarea/contenteditable
// that has focus when the window opens; we click the center-bottom area first, then type.
export const runK3Task = async (prompt: string): Promise<{ ok: boolean; detail: string }> => {
  const open = await openK3Labs();
  await sleep(1200);

  const fw = await focusedWindow();
  if (fw.app.toLowerCase().replace(/\s/g, '') !== K3_PROCESS.toLowerCase().replace(/\s/g, '')) {
    return { ok: false, detail: `K3 Labs window did not take focus (foreground: ${fw.app || fw.title})` };
  }

  const ok = await requestApproval({
    kind: 'os-click',
    title: 'Run task in K3 Labs',
    detail: `Jarvis will type this task into K3 Labs: "${prompt.slice(0, 100)}"`,
    payload: { prompt },
  });
  if (!ok) return { ok: false, detail: 'Denied by user' };

  setAutomationActive(true);
  try {
    // K3 Labs focuses its prompt composer on window focus. Type the task and press Enter.
    await typeText(prompt);
    await sleep(300);
    await pressKey('enter');
    await sleep(400);
  } finally {
    setAutomationActive(false);
  }
  return { ok: true, detail: `Task sent to K3 Labs: "${prompt.slice(0, 80)}"` };
};
