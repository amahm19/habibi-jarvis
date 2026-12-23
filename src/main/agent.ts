// Agent loop: OpenAI-compatible chat completions with tool calling against the Windows bridge.
import { BrowserWindow } from 'electron';
import { getConfig } from './config';
import { runShell } from './toolrunner';
import { requestApproval, setAutomationActive } from './approvals';
import { mouseMove, mouseClick, mouseDrag, scroll, typeText, pressKey, launchApp, listUiElements, captureScreenScript, screenshotToDataUrl } from './windows';
import { runRemotion } from './remotion';
import { speak } from './voice';
import { runK3Task, openK3Labs, isK3Installed } from './k3labs';

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (args: Record<string, unknown>, emit: (step: ToolStepUpdate) => void) => Promise<string>;
  sensitive?: boolean;
}

export interface ToolStepUpdate {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'ok' | 'error';
  detail?: string;
  logs?: string[];
}

const step = (id: string, label: string): ToolStepUpdate => ({ id, label, status: 'running' });

export const TOOLS: ToolDef[] = [
  {
    name: 'capture_screen',
    description: 'Capture a screenshot of the whole screen or a region. Returns a PNG data URL for vision analysis.',
    parameters: { type: 'object', properties: { region: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } } } } },
    run: async (args) => {
      const { ps, captureScreenScript: css, screenshotToDataUrl } = await import('./windows');
      const region = args.region as { x: number; y: number; w: number; h: number } | undefined;
      const r = await ps(css(region));
      return screenshotToDataUrl(r.stdout);
    },
  },
  {
    name: 'list_ui_elements',
    description: 'Inspect the Windows UI Automation accessibility tree: names, types, screen rectangles and enabled state of buttons, inputs and panes in the foreground app.',
    parameters: { type: 'object', properties: {} },
    run: async () => JSON.stringify(await listUiElements(), null, 1),
  },
  {
    name: 'mouse_click',
    description: 'Move the mouse and click. Use list_ui_elements first to find target coordinates.',
    parameters: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string', enum: ['left', 'right'] }, double: { type: 'boolean' } }, required: ['x', 'y'] },
    sensitive: true,
    run: async (args) => {
      const ok = await requestApproval({ kind: 'os-click', title: `Mouse click at (${args.x}, ${args.y})`, detail: 'Jarvis wants to control your mouse.', payload: args });
      if (!ok) return 'Denied by user';
      setAutomationActive(true);
      await mouseClick((args.button as 'left' | 'right') ?? 'left', Boolean(args.double), args.x as number, args.y as number);
      setAutomationActive(false);
      return `Clicked at ${args.x},${args.y}`;
    },
  },
  {
    name: 'type_text',
    description: 'Type text into the currently focused window.',
    parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    sensitive: true,
    run: async (args) => {
      const ok = await requestApproval({ kind: 'os-click', title: 'Type text', detail: `Jarvis wants to type: "${String(args.text).slice(0, 80)}"`, payload: args });
      if (!ok) return 'Denied by user';
      setAutomationActive(true);
      await typeText(String(args.text));
      setAutomationActive(false);
      return 'Typed';
    },
  },
  {
    name: 'press_key',
    description: 'Press a key or hotkey, optionally with ctrl/alt/shift modifiers.',
    parameters: { type: 'object', properties: { key: { type: 'string' }, mods: { type: 'array', items: { type: 'string' } } }, required: ['key'] },
    sensitive: true,
    run: async (args) => {
      const ok = await requestApproval({ kind: 'os-click', title: `Press ${[...(args.mods as string[] ?? []), args.key].join('+')}`, detail: 'Jarvis wants to send a key press.', payload: args });
      if (!ok) return 'Denied by user';
      setAutomationActive(true);
      await pressKey(String(args.key), (args.mods as string[]) ?? []);
      setAutomationActive(false);
      return 'Key pressed';
    },
  },
  {
    name: 'scroll',
    description: 'Scroll the mouse wheel. Positive scrolls down.',
    parameters: { type: 'object', properties: { amount: { type: 'number' } }, required: ['amount'] },
    sensitive: true,
    run: async (args) => { setAutomationActive(true); await scroll(Number(args.amount)); setAutomationActive(false); return 'Scrolled'; },
  },
  {
    name: 'mouse_drag',
    description: 'Drag from one point to another.',
    parameters: { type: 'object', properties: { fromX: { type: 'number' }, fromY: { type: 'number' }, toX: { type: 'number' }, toY: { type: 'number' } }, required: ['fromX', 'fromY', 'toX', 'toY'] },
    sensitive: true,
    run: async (args) => {
      const ok = await requestApproval({ kind: 'os-click', title: 'Mouse drag', detail: 'Jarvis wants to drag across your screen.', payload: args });
      if (!ok) return 'Denied by user';
      setAutomationActive(true);
      await mouseDrag(args.fromX as number, args.fromY as number, args.toX as number, args.toY as number);
      setAutomationActive(false);
      return 'Dragged';
    },
  },
  {
    name: 'launch_app',
    description: 'Launch a Windows application or open a file/URL with the default handler.',
    parameters: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
    run: async (args) => { await launchApp(String(args.target)); return `Launched ${args.target}`; },
  },
  {
    name: 'run_shell',
    description: 'Run a PowerShell/shell command on this Windows machine. Sensitive commands (deletes, installs) require approval.',
    parameters: { type: 'object', properties: { cmd: { type: 'string' } }, required: ['cmd'] },
    run: async (args, emit) => {
      const r = await runShell(String(args.cmd), (u) => emit(u));
      return `exit ${r.code}\n${r.stdout}\n${r.stderr}`;
    },
  },
  {
    name: 'make_video',
    description: 'Generate a Remotion video (1920x1080 YouTube or 1080x1920 Shorts) from a scene description, rendered with FFmpeg.',
    parameters: { type: 'object', properties: { prompt: { type: 'string' }, format: { type: 'string', enum: ['youtube', 'shorts'] }, outName: { type: 'string' } }, required: ['prompt', 'format'] },
    run: async (args, emit) => {
      const r = await runRemotion({ prompt: String(args.prompt), format: (args.format as 'youtube' | 'shorts') ?? 'youtube', outName: String(args.outName ?? `jarvis_${Date.now()}`) }, (u) => emit(u));
      return `Rendered: ${r.mp4Path}`;
    },
  },
  {
    name: 'speak',
    description: 'Speak a short sentence back to the user with TTS. Use sparingly for confirmations and answers.',
    parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    run: async (args) => { await speak(String(args.text)); return 'Spoken'; },
  },
  {
    name: 'run_coding_task',
    description: 'Route a coding task to K3 Labs, the user\'s default coding agent (a desktop AI coding app). Use this whenever the user asks to code, build, fix, refactor, review or explain code, or says "run a coding task" / "let K3 handle it". K3 Labs opens, receives the task and runs it with its own tools.',
    parameters: { type: 'object', properties: { prompt: { type: 'string', description: 'The full coding task to run in K3 Labs' } }, required: ['prompt'] },
    run: async (args) => {
      const r = await runK3Task(String(args.prompt));
      return `${r.ok ? 'OK' : 'FAILED'}: ${r.detail}`;
    },
  },
  {
    name: 'open_k3_labs',
    description: 'Open (or focus) the K3 Labs coding agent app. Use when the user says "open K3", "open this app", "open the coding agent" or wants to see K3 Labs.',
    parameters: { type: 'object', properties: {} },
    run: async () => {
      const r = await openK3Labs();
      return `${r.ok ? 'OK' : 'FAILED'}: ${r.detail}`;
    },
  },
];

const toolSchemas = TOOLS.map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description, parameters: t.parameters } }));

export interface AgentEvent { type: string; data: unknown }

let abortController: AbortController | null = null;

export const cancelAgent = () => { abortController?.abort(); abortController = null; };

export const runAgent = async (prompt: string, imageDataUrl: string | undefined, win: BrowserWindow) => {
  const cfg = getConfig().agent;
  const emit = (ev: AgentEvent) => win.webContents.send('agent:event', ev);
  abortController = new AbortController();
  const signal = abortController.signal;

  const userContent: unknown[] = [{ type: 'text', text: prompt }];
  if (imageDataUrl) userContent.push({ type: 'image_url', image_url: { url: imageDataUrl } });

  const messages: unknown[] = [
    { role: 'system', content: `You are Jarvis, a Windows desktop assistant with full screen vision and OS control. Be concise. When a task needs the screen, capture it first, then act with list_ui_elements and mouse/keyboard tools. Confirm destructive actions. Prefer the fewest steps.${isK3Installed() ? ' K3 Labs is installed and is the user\'s default coding agent: for ANY coding, building, debugging, refactoring or code-explanation request, call the run_coding_task tool with the full task instead of doing it yourself. To just show the app, call open_k3_labs.' : ''}` },
    { role: 'user', content: userContent },
  ];

  let toolSteps: ToolStepUpdate[] = [];
  const pushStep = (s: ToolStepUpdate) => {
    const i = toolSteps.findIndex((x) => x.id === s.id);
    if (i >= 0) toolSteps[i] = s; else toolSteps.push(s);
    emit({ type: 'steps', data: toolSteps });
  };

  try {
    for (let iter = 0; iter < 12; iter++) {
      if (signal.aborted) throw new Error('Cancelled');
      emit({ type: 'state', data: 'thinking' });
      const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) },
        body: JSON.stringify({ model: cfg.model, temperature: cfg.temperature, messages, tools: toolSchemas, tool_choice: 'auto' }),
        signal,
      });
      if (!res.ok) throw new Error(`Model endpoint ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const json = await res.json() as { choices: Array<{ message: { role: string; content: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }> };
      const msg = json.choices[0]?.message;
      if (!msg) throw new Error('Empty model response');
      messages.push(msg);

      if (msg.content) emit({ type: 'content', data: msg.content });

      const calls = msg.tool_calls ?? [];
      if (calls.length === 0) {
        if (msg.content && getConfig().voice.autoSpeak) {
          emit({ type: 'state', data: 'speaking' });
          await speak(msg.content).catch(() => {});
        }
        emit({ type: 'done', data: toolSteps });
        return;
      }

      for (const call of calls) {
        const def = TOOLS.find((t) => t.name === call.function.name);
        if (!def) {
          messages.push({ role: 'tool', tool_call_id: call.id, content: `Unknown tool: ${call.function.name}` });
          continue;
        }
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* keep {} */ }
        const s0 = step(call.id, def.name);
        pushStep({ ...s0, status: 'running', detail: JSON.stringify(args).slice(0, 200) });
        emit({ type: 'state', data: 'thinking' });
        let result: string;
        try {
          result = await def.run(args, pushStep);
          pushStep({ ...s0, status: 'ok', logs: result.split('\n').slice(0, 200) });
        } catch (e) {
          result = `Tool error: ${String(e)}`;
          pushStep({ ...s0, status: 'error', logs: [result] });
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: result.slice(0, 6000) });
      }
    }
    emit({ type: 'done', data: toolSteps });
  } catch (e) {
    emit({ type: 'error', data: String(e) });
    emit({ type: 'done', data: toolSteps });
  } finally {
    abortController = null;
  }
};
