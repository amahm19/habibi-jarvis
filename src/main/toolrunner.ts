// Tool execution helpers: shell with approvals + kill-switch awareness.
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { requestApproval, isAutomationActive } from './approvals';
import type { ToolStepUpdate } from './agent';

const execAsync = promisify(exec);

const SENSITIVE_PATTERNS = [
  /\brm\b|\bdel\b|\bremove-item\b/i,
  /\bformat\b/i,
  /\breg\b.*(delete|remove)/i,
  /\binstall\b|\b uninstall\b/i,
  /\bshutdown\b|\brestart-computer\b/i,
  /-force/i,
  /\bsudo\b/i,
  /\btaskkill\b/i,
  /dangerously/i,
];

export const isSensitiveCommand = (cmd: string) => SENSITIVE_PATTERNS.some((r) => r.test(cmd));

export const runShell = async (
  cmd: string,
  emit?: (u: ToolStepUpdate) => void,
): Promise<{ stdout: string; stderr: string; code: number }> => {
  const sensitive = isSensitiveCommand(cmd);
  if (sensitive) {
    const ok = await requestApproval({
      kind: 'shell',
      title: 'Run shell command',
      detail: cmd,
      payload: { cmd },
    });
    if (!ok) return { stdout: '', stderr: 'Denied by user', code: 1 };
  }
  try {
    const { stdout, stderr } = await execAsync(cmd, { windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
    return { stdout: stdout.slice(0, 60000), stderr: stderr.slice(0, 20000), code: 0 };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; code?: number; message: string };
    return { stdout: (err.stdout ?? '').slice(0, 60000), stderr: (err.stderr ?? err.message).slice(0, 20000), code: err.code ?? 1 };
  }
};

export const deleteFileWithApproval = async (target: string): Promise<boolean> => {
  const ok = await requestApproval({
    kind: 'file-delete',
    title: 'Delete file',
    detail: target,
    payload: { path: target },
  });
  if (!ok) return false;
  fs.rmSync(target, { force: true });
  return true;
};

export const listDir = (dir: string) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).map((d) => {
      const full = path.join(dir, d.name);
      let size = 0;
      if (d.isFile()) { try { size = fs.statSync(full).size; } catch { /* ignore */ } }
      return { name: d.name, kind: d.isDirectory() ? 'dir' as const : 'file' as const, size };
    });
  } catch {
    return [];
  }
};

export const automationBlocked = () => isAutomationActive();
