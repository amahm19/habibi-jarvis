// LLM provider layer: every model call runs in the main process (native Node fetch /
// child_process), never from the renderer, so CORS/CSP never apply.
//  - ollama: local Ollama server (http://127.0.0.1:11434), auto-detects installed models
//  - k3:     headless CLI bundled with Kuro Code (formerly K3 Labs), offline-friendly
//  - custom: any OpenAI-compatible /chat/completions endpoint
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getConfig, type AgentConfig } from './config';
import { resolveK3 } from './k3labs';

export interface ProviderHealth {
  provider: AgentConfig['provider'];
  ok: boolean;
  message: string;
  models: string[];
  /** Suggested fix the UI renders as a one-click action. */
  action?: 'start-ollama' | 'switch-k3' | 'open-settings' | 'fix-k3-key' | null;
  checkedAt: number;
}

export interface ChatTool {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ChatToolCall {
  id: string;
  function: { name: string; arguments: string };
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null | Array<Record<string, unknown>>;
  tool_calls?: ChatToolCall[];
  tool_call_id?: string;
}

export interface ChatResult {
  content: string | null;
  tool_calls?: ChatToolCall[];
  raw?: unknown;
  error?: string;
}

const OLLAMA_TAGS_URL = 'http://127.0.0.1:11434/api/tags';
const OLLAMA_OPENAI = 'http://127.0.0.1:11434/v1';

const withTimeout = async <T>(p: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<T>((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), ms); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const errnoOf = (e: unknown): string => {
  const err = e as { cause?: { code?: string }; code?: string; message?: string };
  return err?.cause?.code ?? err?.code ?? err?.message ?? String(e);
};

// ===== Ollama =====
export const ollamaModels = async (): Promise<{ ok: boolean; models: string[]; error?: string }> => {
  try {
    const res = await withTimeout(fetch(OLLAMA_TAGS_URL, { signal: AbortSignal.timeout(1800) }), 2200);
    if (!res.ok) return { ok: false, models: [], error: `Ollama answered HTTP ${res.status}` };
    const json = await res.json() as { models?: Array<{ name: string }> };
    return { ok: true, models: (json.models ?? []).map((m) => m.name).filter(Boolean) };
  } catch (e) {
    return { ok: false, models: [], error: errnoOf(e) };
  }
};

const tryStartOllama = async (): Promise<boolean> => {
  const guesses = [
    path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Ollama', 'ollama app.exe'),
    path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Ollama', 'ollama.exe'),
  ];
  const exe = guesses.find((g) => { try { return fs.existsSync(g); } catch { return false; } });
  if (!exe) return false;
  try {
    const child = spawn(exe, exe.endsWith('ollama.exe') ? ['serve'] : [], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
  } catch { return false; }
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if ((await ollamaModels()).ok) return true;
  }
  return false;
};

// ===== Custom OpenAI-compatible =====
const customModels = async (baseUrl: string, apiKey: string): Promise<{ ok: boolean; models: string[]; error?: string }> => {
  try {
    const res = await withTimeout(fetch(`${baseUrl.replace(/\/$/, '')}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(4000),
    }), 4500);
    if (!res.ok) return { ok: false, models: [], error: `HTTP ${res.status}${res.status === 401 ? ' (check API key)' : ''}` };
    const json = await res.json() as { data?: Array<{ id: string }> };
    return { ok: true, models: (json.data ?? []).map((m) => m.id).filter(Boolean) };
  } catch (e) {
    return { ok: false, models: [], error: errnoOf(e) };
  }
};

// ===== K3 / Kuro CLI =====
let k3CliWarned = false;
export const k3CliAvailable = (): { ok: boolean; path: string; detail?: string } => {
  const k3 = resolveK3();
  if (!k3.installed) return { ok: false, path: k3.exe, detail: 'Kuro Code (K3 Labs) is not installed on this machine.' };
  if (!fs.existsSync(k3.cli)) return { ok: false, path: k3.exe, detail: `CLI entry not found: ${k3.cli}` };
  return { ok: true, path: k3.exe };
};

const runK3Cli = (prompt: string, opts: { model?: string; cwd?: string; timeoutMs?: number } = {}): Promise<ChatResult> =>
  new Promise((resolve) => {
    const k3 = resolveK3();
    const args = [k3.cli, '-p', prompt, '--output-format', 'json', '--no-save', '--max-turns', '4'];
    if (opts.model) args.push('--model', opts.model);
    if (opts.cwd) args.push('--cwd', opts.cwd);
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(k3.exe, args, {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (e) {
      resolve({ content: null, error: `Could not start ${k3.process} CLI: ${String(e)}` });
      return;
    }
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { try { child.kill(); } catch { /* ignore */ } }, opts.timeoutMs ?? 120000);
    child.stdout?.on('data', (d) => { stdout += d.toString(); });
    child.stderr?.on('data', (d) => { stderr += d.toString(); });
    // CLI blocks on stdin unless it is closed
    try { child.stdin?.end(); } catch { /* ignore */ }
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ content: null, error: `Could not start ${k3.process} CLI: ${String(e)}` });
    });
    child.on('close', () => {
      clearTimeout(timer);
      const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      let result: { type?: string; result?: string; isError?: boolean; error?: string } | undefined;
      for (const line of lines) {
        try {
          const j = JSON.parse(line) as typeof result;
          if (j && (j.type === 'result' || 'result' in j)) result = j;
        } catch { /* not JSON line */ }
      }
      if (!result) {
        // Older builds print plain text
        if (stdout.trim()) { resolve({ content: stdout.trim() }); return; }
        if (!k3CliWarned) { k3CliWarned = true; console.warn('[k3-cli] no JSON result', stderr.slice(-300)); }
        resolve({ content: null, error: stderr.trim().split('\n').slice(-3).join(' ') || 'Kuro Code CLI returned no output.' });
        return;
      }
      if (result.isError || result.error) {
        const raw = result.error || 'Kuro Code CLI returned an error.';
        const hint = /API key|rejected|401|unauthor/i.test(raw)
          ? `${raw} Open Kuro Code → Settings → Providers and re-enter your API key, then retry.`
          : raw;
        resolve({ content: null, error: hint });
        return;
      }
      resolve({ content: result.result ?? '' });
    });
  });

// ===== health =====
export const providerHealth = async (): Promise<ProviderHealth> => {
  const cfg = getConfig().agent;
  const checkedAt = Date.now();
  if (cfg.provider === 'ollama') {
    const r = await ollamaModels();
    if (r.ok) {
      return {
        provider: 'ollama', ok: true, models: r.models, checkedAt, action: null,
        message: r.models.length ? `Ollama running · ${r.models.length} model${r.models.length > 1 ? 's' : ''} installed` : 'Ollama running · no models pulled yet (run: ollama pull llama3.2)',
      };
    }
    return {
      provider: 'ollama', ok: false, models: [], checkedAt, action: 'start-ollama',
      message: 'Ollama not running on port 11434 — click to start or switch to K3 CLI',
    };
  }
  if (cfg.provider === 'k3') {
    const c = k3CliAvailable();
    if (!c.ok) return { provider: 'k3', ok: false, models: [], checkedAt, action: 'open-settings', message: c.detail ?? 'Kuro Code CLI unavailable' };
    return { provider: 'k3', ok: true, models: [], checkedAt, action: null, message: `Kuro Code CLI ready (${resolveK3().process})` };
  }
  const base = cfg.baseUrl || 'http://127.0.0.1:11434/v1';
  const r = await customModels(base, cfg.apiKey);
  if (r.ok) {
    return { provider: 'custom', ok: true, models: r.models, checkedAt, action: cfg.model ? null : 'open-settings', message: `Connected to ${base}${cfg.model ? '' : ' · pick a model'}` };
  }
  if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|timeout/i.test(r.error ?? '')) {
    return { provider: 'custom', ok: false, models: [], checkedAt, action: 'open-settings', message: `${base} unreachable (${r.error}) — check the Base URL or switch to K3 CLI` };
  }
  return { provider: 'custom', ok: false, models: [], checkedAt, action: 'open-settings', message: `${base}: ${r.error}` };
};

export const startOllama = async (): Promise<ProviderHealth> => {
  await tryStartOllama();
  return providerHealth();
};

export const listModels = async (): Promise<string[]> => {
  const cfg = getConfig().agent;
  if (cfg.provider === 'ollama') return (await ollamaModels()).models;
  if (cfg.provider === 'custom') return (await customModels(cfg.baseUrl, cfg.apiKey)).models;
  return [];
};

// ===== chat =====
const chatViaK3 = async (messages: ChatMessage[]): Promise<ChatResult> => {
  // Headless CLI is single-shot: flatten the conversation (including tool results) to one prompt.
  const transcript = messages
    .map((m) => {
      const c = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
      if (m.role === 'system') return `[System]\n${c}`;
      if (m.role === 'tool') return `[Tool result for ${m.tool_call_id ?? 'call'}]\n${c}`;
      return `[${m.role}]\n${c}`;
    })
    .join('\n\n')
    .slice(-24000);
  const cfg = getConfig().agent;
  const r = await runK3Cli(transcript, { model: cfg.model || undefined, cwd: process.env.USERPROFILE });
  if (r.error) return { content: null, error: r.error };
  return { content: r.content ?? '' };
};

export const chatComplete = async (messages: ChatMessage[], tools?: ChatTool[], signal?: AbortSignal): Promise<ChatResult> => {
  const cfg = getConfig().agent;
  if (cfg.provider === 'k3') return chatViaK3(messages);

  const base = cfg.provider === 'ollama' ? OLLAMA_OPENAI : (cfg.baseUrl || OLLAMA_OPENAI).replace(/\/+$/, '');
  const models = cfg.provider === 'ollama' ? await ollamaModels() : null;
  const model = cfg.model || (cfg.provider === 'ollama' ? (models?.models[0] ?? '') : '');

  if (cfg.provider === 'ollama' && !(await ollamaModels()).ok) {
    return { content: null, error: 'Ollama not running on port 11434 — click to start or switch to K3 CLI.' };
  }
  if (!model) {
    return { content: null, error: cfg.provider === 'ollama' ? 'No Ollama models installed. Run: ollama pull llama3.2' : 'No model selected — open Provider settings and choose a model.' };
  }

  let lastErr = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) },
        body: JSON.stringify({ model, temperature: cfg.temperature, messages, ...(tools && tools.length ? { tools, tool_choice: 'auto' } : {}) }),
        signal: signal ?? AbortSignal.timeout(120000),
      });
      if (!res.ok) {
        const body = (await res.text()).slice(0, 300);
        lastErr = res.status === 401 ? `Endpoint rejected the API key (HTTP 401). Check the key in Provider settings. ${body}` : `HTTP ${res.status}: ${body}`;
        // 4xx (except 429) won't improve by retrying
        if (res.status >= 400 && res.status < 500 && res.status !== 429) break;
        continue;
      }
      const json = await res.json() as { choices?: Array<{ message?: { content?: string | null; tool_calls?: ChatToolCall[] } }> };
      const msg = json.choices?.[0]?.message;
      if (!msg) return { content: null, error: 'Empty model response' };
      return { content: msg.content ?? null, tool_calls: msg.tool_calls ?? [], raw: msg };
    } catch (e) {
      const code = errnoOf(e);
      if (code === 'ECONNREFUSED' || /fetch failed/i.test(code)) {
        lastErr = cfg.provider === 'ollama'
          ? 'Ollama not running on port 11434 — click to start or switch to K3 CLI.'
          : `${base} is unreachable (${code}). Check the Base URL in Provider settings.`;
        if (attempt === 0) { await new Promise((r) => setTimeout(r, 350)); continue; }
        break;
      }
      if (/abort/i.test(code)) { lastErr = 'Cancelled'; break; }
      lastErr = `Connection error (${code})`;
      if (attempt === 0) continue;
    }
  }
  return { content: null, error: lastErr || 'Model request failed' };
};
