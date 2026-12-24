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

export type ProviderKind = 'ollama' | 'k3' | 'custom';

export interface VoiceConfig {
  sttModel: string;
  ttsProvider: 'edge' | 'kokoro';
  ttsVoice: string;
  rate: number;
  autoSpeak: boolean;
  micDeviceId: string;
}

export interface AgentConfig {
  provider: ProviderKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

export interface OrbThemeConfig {
  colorFrom: string;
  colorTo: string;
}

export interface JarvisConfig {
  agent: AgentConfig;
  voice: VoiceConfig;
  orb: string;
  orbTheme: OrbThemeConfig;
  interactionMode: 'voice' | 'chat';
}

export interface ProviderHealth {
  provider: ProviderKind;
  ok: boolean;
  message: string;
  models: string[];
  action?: 'start-ollama' | 'switch-k3' | 'open-settings' | 'fix-k3-key' | null;
  checkedAt: number;
}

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
  onModeChanged(cb: (mode: AppMode) => void): () => void;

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

  // K3 Labs / Kuro Code (default coding agent)
  k3Open(): Promise<{ ok: boolean; detail: string }>;
  k3RunTask(prompt: string): Promise<{ ok: boolean; detail: string }>;
  k3Status(): Promise<{ installed: boolean; path: string; process?: string }>;

  // providers
  providerHealth(): Promise<ProviderHealth>;
  providerListModels(): Promise<string[]>;
  providerStartOllama(): Promise<ProviderHealth>;
  providerGetAll(): Promise<JarvisConfig>;
  providerSet(cfg: Partial<JarvisConfig>): Promise<JarvisConfig>;
  providerSetMode(mode: 'voice' | 'chat'): Promise<'voice' | 'chat'>;
  providerTest(prompt?: string): Promise<{ ok: boolean; detail: string }>;
  onProviderHealth(cb: (h: ProviderHealth) => void): () => void;

  // updater
  updateCheck(): Promise<UpdateInfo>;
  updateInstall(): Promise<UpdateInfo>;
  updateState(): Promise<UpdateInfo>;
  updateOpenPage(): Promise<void>;
  onUpdateState(cb: (s: UpdateInfo) => void): () => void;

  // misc
  getVersions(): Promise<{ app: string; electron: string; node: string; chrome: string }>;
  openPath(path: string): Promise<void>;
}

const IDLE_UPDATE: UpdateInfo = { status: 'idle', current: '0.0.0', latest: '', notes: '', assetName: '', assetUrl: '', htmlUrl: '', progress: 0, message: '' };

const defaultCfg: JarvisConfig = {
  agent: { provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: '', model: '', temperature: 0.4 },
  voice: { sttModel: 'large-v3-turbo', ttsProvider: 'edge', ttsVoice: 'en-US-GuyNeural', rate: 1, autoSpeak: true, micDeviceId: '' },
  orb: 'nebula',
  orbTheme: { colorFrom: '#536684', colorTo: '#DCE3EF' },
  interactionMode: 'chat',
};

const stubCfgOk: ProviderHealth = { provider: 'ollama', ok: false, message: 'Browser dev mode: no native bridge', models: [], action: 'open-settings', checkedAt: 0 };

const stub: JarvisBridge = {
  getMode: () => Promise.resolve('full'),
  setMode: () => Promise.resolve(),
  toggleMode: () => Promise.resolve('full'),
  setPillPosition: () => Promise.resolve(),
  minimizeToTray: () => Promise.resolve(),
  quitApp: () => Promise.resolve(),
  onModeChanged: () => () => {},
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
  getAgentConfig: () => Promise.resolve(defaultCfg.agent),
  setAgentConfig: () => Promise.resolve(),
  runAgent: () => Promise.resolve(),
  cancelAgent: () => Promise.resolve(),
  onAgentEvent: () => () => {},
  getVoiceConfig: () => Promise.resolve(defaultCfg.voice),
  setVoiceConfig: () => Promise.resolve(),
  sttTranscribe: () => Promise.resolve({ text: '' }),
  ttsSpeak: () => Promise.resolve({ audioPath: '', captions: [] }),
  ttsStop: () => Promise.resolve(),
  onTtsLevel: () => () => {},
  runRemotion: () => Promise.resolve({ mp4Path: '' }),
  k3Open: () => Promise.resolve({ ok: false, detail: 'browser dev mode' }),
  k3RunTask: () => Promise.resolve({ ok: false, detail: 'browser dev mode' }),
  k3Status: () => Promise.resolve({ installed: false, path: '', process: 'Kuro Code' }),
  providerHealth: () => Promise.resolve(stubCfgOk),
  providerListModels: () => Promise.resolve([]),
  providerStartOllama: () => Promise.resolve(stubCfgOk),
  providerGetAll: () => Promise.resolve(defaultCfg),
  providerSet: (cfg) => Promise.resolve({ ...defaultCfg, ...cfg }),
  providerSetMode: (mode) => Promise.resolve(mode),
  providerTest: () => Promise.resolve({ ok: false, detail: 'browser dev mode' }),
  onProviderHealth: () => () => {},
  updateCheck: () => Promise.resolve(IDLE_UPDATE),
  updateInstall: () => Promise.resolve(IDLE_UPDATE),
  updateState: () => Promise.resolve(IDLE_UPDATE),
  updateOpenPage: () => Promise.resolve(),
  onUpdateState: () => () => {},
  getVersions: () => Promise.resolve({ app: '0.1.0', electron: 'browser', node: '-', chrome: '-' }),
  openPath: () => Promise.resolve(),
};

export const jarvis: JarvisBridge = (window as unknown as { jarvis?: JarvisBridge }).jarvis ?? stub;
export const isDesktop = Boolean((window as unknown as { jarvis?: JarvisBridge }).jarvis);
