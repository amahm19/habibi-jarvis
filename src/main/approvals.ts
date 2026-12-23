// Permission approvals + automation kill switch.
import { BrowserWindow, globalShortcut } from 'electron';

export interface Approval {
  id: string;
  kind: 'shell' | 'file-delete' | 'os-click' | 'clipboard' | 'screen-control';
  title: string;
  detail: string;
  payload: Record<string, unknown>;
  createdAt: number;
  resolve?: (allow: boolean) => void;
}

const approvals = new Map<string, Approval>();
let mainWindow: BrowserWindow | null = null;
let screenControlMode: 'off' | 'ask' | 'auto' = 'ask';
let killArmed = false;
let killListener: ((reason: string) => void) | null = null;

export const initApprovals = (win: BrowserWindow) => { mainWindow = win; };

export const setScreenControlMode = (mode: typeof screenControlMode) => {
  screenControlMode = mode;
  mainWindow?.webContents.send('agent:event', { type: 'screen-control', data: { mode } });
};
export const getScreenControlMode = () => screenControlMode;

export const requestApproval = (a: Omit<Approval, 'id' | 'createdAt'>): Promise<boolean> => {
  const id = `ap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const full: Approval = { ...a, id, createdAt: Date.now() };
  return new Promise((resolve) => {
    if (screenControlMode === 'auto') { resolve(true); return; }
    if (screenControlMode === 'off') { resolve(false); return; }
    full.resolve = resolve;
    approvals.set(id, full);
    mainWindow?.webContents.send('approvals:new', publicApproval(full));
  });
};

export const publicApproval = (a: Approval) => ({ id: a.id, kind: a.kind, title: a.title, detail: a.detail, payload: a.payload, createdAt: a.createdAt });

export const resolveApproval = (id: string, allow: boolean) => {
  const a = approvals.get(id);
  if (!a) return false;
  a.resolve?.(allow);
  approvals.delete(id);
  return true;
};

export const listApprovals = () => [...approvals.values()].map(publicApproval);

// ===== double-escape kill switch =====
// The main process listens for two Escapes within 600ms while automation is active.
let lastEscape = 0;
let automationActive = false;

export const setAutomationActive = (active: boolean) => { automationActive = active; };
export const isAutomationActive = () => automationActive;

export const notifyEscape = () => {
  const now = Date.now();
  if (now - lastEscape < 600) {
    // double escape: kill
    lastEscape = 0;
    if (killListener) killListener('Double-Escape kill switch triggered');
    mainWindow?.webContents.send('killed', { reason: 'Double-Escape kill switch triggered', at: now });
    mainWindow?.webContents.send('agent:event', { type: 'killed', data: { reason: 'Double-Escape kill switch' } });
    automationActive = false;
    return true;
  }
  lastEscape = now;
  return false;
};

export const onKilled = (cb: (reason: string) => void) => { killListener = cb; };

export const initKillSwitch = (win: BrowserWindow) => {
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.key === 'Escape' && !input.alt && !input.control) notifyEscape();
  });
};
