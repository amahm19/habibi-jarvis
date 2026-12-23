// Renderer-side typed API. In production this is exposed via preload contextBridge;
// in browser dev mode (vite) it falls back to a stub so the UI still renders.
export interface ApprovalRequest {
  id: string;
  kind: 'shell' | 'file-delete' | 'os-click' | 'clipboard' | 'screen-control';
  title: string;
  detail: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface TelemetrySample {
  cpu: number;
  ram: number;
  ramTotal: number;
  ramUsed: number;
  uptime: number;
  cpuModel: string;
  hostname: string;
}

export interface ScreenControlState {
  mode: 'off' | 'ask' | 'auto';
  killArmed: boolean;
}

export interface ToolStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'ok' | 'error';
  detail?: string;
  logs?: string[];
  startedAt?: number;
  endedAt?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  steps?: ToolStep[];
  createdAt: number;
  streaming?: boolean;
}

export interface SessionInfo {
  id: string;
  title: string;
  createdAt: number;
  messages: ChatMessage[];
}

export interface VoiceConfig {
  sttEndpoint: string;
  sttModel: string;
  ttsProvider: 'edge' | 'kokoro';
  ttsVoice: string;
  rate: number;
  autoSpeak: boolean;
}

export interface AgentConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

export type AppMode = 'full' | 'pill';

export interface OrbPreference {
  orb: string;
  mode: AppMode;
}

export interface JarvisBridge {
  // window / mode
  getMode(): Promise<AppMode>;
  setMode(mode: AppMode): Promise<void>;
  toggleMode(): Promise<AppMode>;
  setPillPosition(x: number, y: number): Promise<void>;
  minimizeToTray(): Promise<void>;
  quitApp(): Promise<void>;

  // global hotkeys
  onHotkey(cb: (hotkey: string) => void): () => void;

  // telemetry
  getTelemetry(): Promise<TelemetrySample>;
  getFocusedWindow(): Promise<{ title: string; app: string }>;
  onTelemetry(cb: (t: TelemetrySample) => void): () => void;

  // screen capture + control
  captureScreen(): Promise<{ dataUrl: string }>;
  captureActiveWindow(): Promise<{ dataUrl: string; title: string; app: string }>;
  listUiElements(): Promise<Array<{ name: string; type: string; rect: { x: number; y: number; w: number; h: number }; enabled: boolean }>>;
  mouseMove(x: number, y: number): Promise<void>;
  mouseClick(button: 'left' | 'right', double: boolean, x?: number, y?: number): Promise<void>;
  mouseDrag(fromX: number, fromY: number, toX: number, toY: number): Promise<void>;
  scroll(amount: number): Promise<void>;
  typeText(text: string): Promise<void>;
  pressKey(key: string, mods?: string[]): Promise<void>;
  launchApp(target: string): Promise<void>;
  setScreenControl(mode: ScreenControlState['mode']): Promise<void>;
  getScreenControl(): Promise<ScreenControlState>;
  armKillSwitch(): Promise<void>;
  onKilled(cb: (reason: string) => void): () => void;

  // approvals
  getApprovals(): Promise<ApprovalRequest[]>;
  resolveApproval(id: string, allow: boolean): Promise<void>;
  onNewApproval(cb: (a: ApprovalRequest) => void): () => void;

  // shell
  runShell(cmd: string, opts?: { sensitive?: boolean }): Promise<{ stdout: string; stderr: string; code: number }>;
  listDir(path: string): Promise<Array<{ name: string; kind: 'file' | 'dir'; size: number }>>;
  deleteFile(path: string): Promise<void>;

  // agent
  getAgentConfig(): Promise<AgentConfig>;
  setAgentConfig(cfg: AgentConfig): Promise<void>;
  runAgent(prompt: string, imageDataUrl?: string): Promise<void>;
  cancelAgent(): Promise<void>;
  onAgentEvent(cb: (ev: { type: string; data: unknown }) => void): () => void;

  // voice
  getVoiceConfig(): Promise<VoiceConfig>;
  setVoiceConfig(cfg: VoiceConfig): Promise<void>;
  sttTranscribe(wavDataUrl: string): Promise<{ text: string }>;
  ttsSpeak(text: string): Promise<{ audioPath: string; captions: Array<{ word: string; start: number; end: number }> }>;
  ttsStop(): Promise<void>;
  onTtsLevel(cb: (level: number) => void): () => void;

  // remotion
  runRemotion(opts: { prompt: string; format: 'youtube' | 'shorts'; outName: string }): Promise<{ mp4Path: string }>;

  // K3 Labs (default coding agent)
  k3Open(): Promise<{ ok: boolean; detail: string }>;
  k3RunTask(prompt: string): Promise<{ ok: boolean; detail: string }>;
  k3Status(): Promise<{ installed: boolean; path: string }>;

  // misc
  getVersions(): Promise<{ app: string; electron: string; node: string; chrome: string }>;
  openPath(path: string): Promise<void>;
}

const stub: JarvisBridge = {
  getMode: () => Promise.resolve('full'),
  setMode: () => Promise.resolve(),
  toggleMode: () => Promise.resolve('full'),
  setPillPosition: () => Promise.resolve(),
  minimizeToTray: () => Promise.resolve(),
  quitApp: () => Promise.resolve(),
  onHotkey: () => () => {},
  getTelemetry: () => Promise.resolve({ cpu: 0, ram: 0, ramTotal: 0, ramUsed: 0, uptime: 0, cpuModel: 'browser dev', hostname: 'localhost' }),
  getFocusedWindow: () => Promise.resolve({ title: 'Jarvis (browser dev)', app: 'chrome' }),
  onTelemetry: () => () => {},
  captureScreen: () => Promise.resolve({ dataUrl: '' }),
  captureActiveWindow: () => Promise.resolve({ dataUrl: '', title: '', app: '' }),
  listUiElements: () => Promise.resolve([]),
  mouseMove: () => Promise.resolve(),
  mouseClick: () => Promise.resolve(),
  mouseDrag: () => Promise.resolve(),
  scroll: () => Promise.resolve(),
  typeText: () => Promise.resolve(),
  pressKey: () => Promise.resolve(),
  launchApp: () => Promise.resolve(),
  setScreenControl: () => Promise.resolve(),
  getScreenControl: () => Promise.resolve({ mode: 'off', killArmed: false }),
  armKillSwitch: () => Promise.resolve(),
  onKilled: () => () => {},
  getApprovals: () => Promise.resolve([]),
  resolveApproval: () => Promise.resolve(),
  onNewApproval: () => () => {},
  runShell: () => Promise.resolve({ stdout: '', stderr: 'browser dev mode: shell disabled', code: 1 }),
  listDir: () => Promise.resolve([]),
  deleteFile: () => Promise.resolve(),
  getAgentConfig: () => Promise.resolve({ baseUrl: 'http://localhost:1234/v1', apiKey: '', model: 'local-model', temperature: 0.4 }),
  setAgentConfig: () => Promise.resolve(),
  runAgent: () => Promise.resolve(),
  cancelAgent: () => Promise.resolve(),
  onAgentEvent: () => () => {},
  getVoiceConfig: () => Promise.resolve({ sttEndpoint: 'http://localhost:9000/v1', sttModel: 'large-v3-turbo', ttsProvider: 'edge', ttsVoice: 'en-US-GuyNeural', rate: 1, autoSpeak: true }),
  setVoiceConfig: () => Promise.resolve(),
  sttTranscribe: () => Promise.resolve({ text: '' }),
  ttsSpeak: () => Promise.resolve({ audioPath: '', captions: [] }),
  ttsStop: () => Promise.resolve(),
  onTtsLevel: () => () => {},
  runRemotion: () => Promise.resolve({ mp4Path: '' }),
  k3Open: () => Promise.resolve({ ok: false, detail: 'browser dev mode' }),
  k3RunTask: () => Promise.resolve({ ok: false, detail: 'browser dev mode' }),
  k3Status: () => Promise.resolve({ installed: false, path: '' }),
  getVersions: () => Promise.resolve({ app: '0.1.0', electron: 'browser', node: '-', chrome: '-' }),
  openPath: () => Promise.resolve(),
};

export const jarvis: JarvisBridge = (window as unknown as { jarvis?: JarvisBridge }).jarvis ?? stub;
export const isDesktop = Boolean((window as unknown as { jarvis?: JarvisBridge }).jarvis);
