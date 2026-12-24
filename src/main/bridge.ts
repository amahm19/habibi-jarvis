// Preload: exposes a typed, narrow surface from main to renderer.
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel: string) => (cb: (data: unknown) => void) => {
  const handler = (_event: unknown, data: unknown) => cb(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('jarvis', {
  // window / mode
  getMode: () => ipcRenderer.invoke('mode:get'),
  setMode: (mode: string) => ipcRenderer.invoke('mode:set', mode),
  toggleMode: () => ipcRenderer.invoke('mode:toggle'),
  setPillPosition: (x: number, y: number) => ipcRenderer.invoke('pill:position', { x, y }),
  minimizeToTray: () => ipcRenderer.invoke('window:minimizeToTray'),
  quitApp: () => ipcRenderer.invoke('app:quit'),
  onHotkey: on('hotkey'),
  onModeChanged: on('mode:changed'),

  // telemetry
  getTelemetry: () => ipcRenderer.invoke('telemetry:get'),
  getFocusedWindow: () => ipcRenderer.invoke('window:focused'),
  onTelemetry: on('telemetry'),

  // screen
  captureScreen: () => ipcRenderer.invoke('screen:capture'),
  captureActiveWindow: () => ipcRenderer.invoke('screen:captureWindow'),
  listUiElements: () => ipcRenderer.invoke('uia:list'),
  mouseMove: (x: number, y: number) => ipcRenderer.invoke('mouse:move', { x, y }),
  mouseClick: (button: string, double: boolean, x?: number, y?: number) => ipcRenderer.invoke('mouse:click', { button, double, x, y }),
  mouseDrag: (fromX: number, fromY: number, toX: number, toY: number) => ipcRenderer.invoke('mouse:drag', { fromX, fromY, toX, toY }),
  scroll: (amount: number) => ipcRenderer.invoke('scroll', { amount }),
  typeText: (text: string) => ipcRenderer.invoke('kb:type', { text }),
  pressKey: (key: string, mods?: string[]) => ipcRenderer.invoke('kb:press', { key, mods }),
  launchApp: (target: string) => ipcRenderer.invoke('app:launch', { target }),
  setScreenControl: (mode: string) => ipcRenderer.invoke('screencontrol:set', mode),
  getScreenControl: () => ipcRenderer.invoke('screencontrol:get'),
  armKillSwitch: () => ipcRenderer.invoke('killswitch:arm'),
  onKilled: on('killed'),

  // approvals
  getApprovals: () => ipcRenderer.invoke('approvals:list'),
  resolveApproval: (id: string, allow: boolean) => ipcRenderer.invoke('approvals:resolve', { id, allow }),
  onNewApproval: on('approvals:new'),

  // shell
  runShell: (cmd: string, opts?: Record<string, unknown>) => ipcRenderer.invoke('shell:run', { cmd, opts }),
  listDir: (path: string) => ipcRenderer.invoke('fs:listDir', { path }),
  deleteFile: (path: string) => ipcRenderer.invoke('fs:delete', { path }),

  // agent
  getAgentConfig: () => ipcRenderer.invoke('agent:getConfig'),
  setAgentConfig: (cfg: unknown) => ipcRenderer.invoke('agent:setConfig', cfg),
  runAgent: (prompt: string, imageDataUrl?: string) => ipcRenderer.invoke('agent:run', { prompt, imageDataUrl }),
  cancelAgent: () => ipcRenderer.invoke('agent:cancel'),
  onAgentEvent: on('agent:event'),

  // voice
  getVoiceConfig: () => ipcRenderer.invoke('voice:getConfig'),
  setVoiceConfig: (cfg: unknown) => ipcRenderer.invoke('voice:setConfig', cfg),
  sttTranscribe: (wavDataUrl: string) => ipcRenderer.invoke('voice:stt', { wavDataUrl }),
  ttsSpeak: (text: string) => ipcRenderer.invoke('voice:tts', { text }),
  ttsStop: () => ipcRenderer.invoke('voice:ttsStop'),
  onTtsLevel: on('voice:ttsLevel'),

  // remotion
  runRemotion: (opts: Record<string, unknown>) => ipcRenderer.invoke('remotion:run', opts),

  // K3 Labs / Kuro Code
  k3Open: () => ipcRenderer.invoke('k3:open'),
  k3RunTask: (prompt: string) => ipcRenderer.invoke('k3:runTask', { prompt }),
  k3Status: () => ipcRenderer.invoke('k3:status'),

  // providers
  providerHealth: () => ipcRenderer.invoke('provider:health'),
  providerListModels: () => ipcRenderer.invoke('provider:listModels'),
  providerStartOllama: () => ipcRenderer.invoke('provider:startOllama'),
  providerGetAll: () => ipcRenderer.invoke('provider:getAll'),
  providerSet: (cfg: unknown) => ipcRenderer.invoke('provider:set', cfg),
  providerSetMode: (mode: string) => ipcRenderer.invoke('provider:setMode', { mode }),
  providerTest: (prompt?: string) => ipcRenderer.invoke('provider:test', { prompt }),
  onProviderHealth: on('provider:health'),

  // updater
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  updateState: () => ipcRenderer.invoke('update:state'),
  updateOpenPage: () => ipcRenderer.invoke('update:page'),
  onUpdateState: on('update:state'),

  // misc
  getVersions: () => ipcRenderer.invoke('app:versions'),
  openPath: (path: string) => ipcRenderer.invoke('shell:openPath', { path }),
});
