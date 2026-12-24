// Settings modal: Provider & Connection, Microphone, Orb Colors, Updates.
import { useEffect, useState } from 'react';
import { X, Server, Mic, Palette, RefreshCw, Download, Play, Square, Check, TriangleAlert, Loader2, ExternalLink, Wrench } from 'lucide-react';
import { cn } from '@/lib/utils';
import { jarvis, type JarvisConfig, type ProviderHealth, type ProviderKind, type UpdateInfo } from '@/lib/bridge';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { OrbThemePicker } from '@/components/settings/OrbThemePicker';
import { listMicrophones } from '@/orbs/lib/use-audio-level';

type Tab = 'providers' | 'mic' | 'orb' | 'updates';

const PROVIDERS: Array<{ id: ProviderKind; name: string; hint: string }> = [
  { id: 'ollama', name: 'Local Ollama', hint: 'http://127.0.0.1:11434 · auto-detects installed models' },
  { id: 'k3', name: 'K3 Labs CLI (k3)', hint: 'spawns the coding agent subprocess directly · works offline, no HTTP server' },
  { id: 'custom', name: 'Custom OpenAI-Compatible API', hint: 'Base URL + optional API key + model' },
];

export function SettingsModal({ tab: initialTab, onClose, config, onConfigChange, health, onHealth, update, onUpdate }: {
  tab?: Tab;
  onClose: () => void;
  config: JarvisConfig;
  onConfigChange: (patch: Partial<JarvisConfig>) => void;
  health: ProviderHealth | null;
  onHealth: (h: ProviderHealth) => void;
  update: UpdateInfo | null;
  onUpdate: (u: UpdateInfo) => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab ?? 'providers');
  const [models, setModels] = useState<string[]>([]);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [mics, setMics] = useState<Array<{ id: string; label: string }>>([]);
  const [micBusy, setMicBusy] = useState(false);
  const [agent, setAgent] = useState(config.agent);
  const [voice, setVoice] = useState(config.voice);

  useEffect(() => { setAgent(config.agent); }, [config.agent]);
  useEffect(() => { setVoice(config.voice); }, [config.voice]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // auto-refresh models whenever the provider tab is opened or provider changes
  useEffect(() => {
    if (tab !== 'providers') return;
    setModels([]);
    setTestResult(null);
    const cached = health?.provider === agent.provider ? health.models : [];
    if (cached.length) setModels(cached);
    setModelsBusy(true);
    void jarvis.providerListModels().then((m) => setModels(m)).catch(() => {}).finally(() => setModelsBusy(false));
  }, [tab, agent.provider]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (tab !== 'mic') return;
    setMicBusy(true);
    void listMicrophones().then(setMics).finally(() => setMicBusy(false));
  }, [tab]);

  const refreshHealth = async (h?: ProviderHealth) => {
    const next = h ?? (await jarvis.providerHealth());
    onHealth(next);
    return next;
  };

  const saveAgent = async (patch: Partial<JarvisConfig['agent']>) => {
    const nextAgent = { ...agent, ...patch };
    setAgent(nextAgent);
    onConfigChange({ agent: nextAgent });
    await jarvis.providerSet({ agent: nextAgent });
    setTestResult(null);
    void jarvis.providerListModels().then(setModels).catch(() => {});
    await refreshHealth();
  };

  const saveVoice = async (patch: Partial<JarvisConfig['voice']>) => {
    const next = { ...voice, ...patch };
    setVoice(next);
    onConfigChange({ voice: next });
    await jarvis.providerSet({ voice: next });
  };

  const chooseProvider = async (id: ProviderKind) => {
    const defaults: Partial<JarvisConfig['agent']> = id === 'ollama' ? { baseUrl: 'http://127.0.0.1:11434/v1' }
      : id === 'k3' ? { baseUrl: '', apiKey: '', model: '' } : {};
    await saveAgent({ provider: id, ...defaults, ...(id === 'custom' ? {} : { apiKey: id === 'ollama' ? '' : agent.apiKey }) });
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await jarvis.providerTest('Reply with exactly: OK');
      setTestResult(r);
      await refreshHealth();
    } catch (e) {
      setTestResult({ ok: false, detail: String(e) });
    } finally { setTesting(false); }
  };

  const startOllama = async () => {
    setStarting(true);
    try {
      const h = await jarvis.providerStartOllama();
      onHealth(h);
      if (h.ok) setModels(await jarvis.providerListModels());
    } finally { setStarting(false); }
  };

  const checkUpdate = async () => {
    const u = await jarvis.updateCheck();
    onUpdate(u);
  };
  const installUpdate = async () => {
    onUpdate({ ...(update ?? { status: 'idle', current: '', latest: '', notes: '', assetName: '', assetUrl: '', htmlUrl: '', progress: 0, message: '' }), status: 'downloading', message: 'Starting update…' });
    const u = await jarvis.updateInstall();
    onUpdate(u);
  };

  const ok = health?.ok ?? false;

  const TabBtn = ({ id, icon: Icon, label }: { id: Tab; icon: typeof Server; label: string }) => (
    <button
      onClick={() => setTab(id)}
      className={cn('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
        tab === id ? 'bg-[#536684]/25 text-[#DCE3EF] border border-[#536684]' : 'text-[#98A9C4] hover:text-[#DCE3EF] border border-transparent')}
    ><Icon className="size-3.5" />{label}</button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0e17]/70 p-6 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#303D59] bg-[#1E263B] shadow-2xl app-no-drag">
        <div className="flex items-center gap-2 border-b border-[#303D59] bg-[#111522] px-4 py-3">
          <Wrench className="size-4 text-[#536684]" />
          <span className="text-sm font-semibold text-[#DCE3EF]">Settings</span>
          <div className="mx-2 flex flex-1 items-center gap-1">
            <TabBtn id="providers" icon={Server} label="Providers" />
            <TabBtn id="mic" icon={Mic} label="Microphone" />
            <TabBtn id="orb" icon={Palette} label="Orb Colors" />
            <TabBtn id="updates" icon={Download} label="Updates" />
          </div>
          <Button variant="ghost" size="icon" className="size-7" onClick={onClose}><X className="size-4" /></Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'providers' && (
            <>
              <div className="flex items-center justify-between rounded-xl border border-[#303D59] bg-[#111522] px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className={cn('size-2 rounded-full', ok ? 'bg-[#4ade80]' : 'bg-[#f87171]')} />
                  <span className="text-xs text-[#DCE3EF]">{health ? (health.ok ? 'Connected' : 'Not connected') : 'Checking…'}</span>
                  <span className="max-w-[380px] truncate text-[11px] text-[#98A9C4]" title={health?.message}>{health?.message ?? ''}</span>
                </div>
                <Button variant="ghost" size="sm" className="h-7" onClick={() => void refreshHealth()}><RefreshCw className="size-3" />Recheck</Button>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => void chooseProvider(p.id)}
                    className={cn('flex items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
                      agent.provider === p.id ? 'border-[#536684] bg-[#111522]' : 'border-[#303D59] bg-[#111522]/50 hover:border-[#536684]')}
                  >
                    <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border', agent.provider === p.id ? 'border-[#DCE3EF]' : 'border-[#536684]')}>
                      {agent.provider === p.id && <span className="size-2 rounded-full bg-[#DCE3EF]" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-[#DCE3EF]">{p.name}</span>
                      <span className="block text-[11px] text-[#98A9C4]">{p.hint}</span>
                    </span>
                  </button>
                ))}
              </div>

              {agent.provider === 'ollama' && (
                <div className="space-y-2 rounded-xl border border-[#303D59] bg-[#111522] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-wider text-[#98A9C4]">Ollama models {modelsBusy && <Loader2 className="ml-1 inline size-3 animate-spin" />}</span>
                    {!ok && (
                      <Button size="sm" variant="elev" className="h-7" disabled={starting} onClick={() => void startOllama()}>
                        {starting ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}Start Ollama
                      </Button>
                    )}
                  </div>
                  {models.length === 0 && <p className="text-[11px] text-[#536684]">No models detected. Start Ollama, then run <code className="font-mono text-[#98A9C4]">ollama pull llama3.2</code>.</p>}
                  <div className="flex flex-wrap gap-1.5">
                    {models.map((m) => (
                      <button key={m} onClick={() => void saveAgent({ model: m })}
                        className={cn('rounded-full border px-2.5 py-1 text-[11px]', agent.model === m ? 'border-[#536684] bg-[#536684]/25 text-[#DCE3EF]' : 'border-[#303D59] text-[#98A9C4] hover:border-[#536684]')}>{m}</button>
                    ))}
                  </div>
                  <p className="text-[10px] text-[#536684]">Requests go through the main process (no CORS/CSP). Ollama is reached at 127.0.0.1:11434.</p>
                </div>
              )}

              {agent.provider === 'k3' && (
                <div className="space-y-2 rounded-xl border border-[#303D59] bg-[#111522] p-3">
                  <p className="text-[11px] text-[#98A9C4]">Jarvis spawns the <code className="font-mono text-[#DCE3EF]">Kuro Code</code> (K3 Labs) CLI headlessly with <code className="font-mono">ELECTRON_RUN_AS_NODE=1</code>. If the CLI reports <em>“Custom endpoint rejected the API key”</em>, open Kuro Code → Settings → Providers and re-enter your API key.</p>
                  <label className="block text-[11px] text-[#98A9C4]">Model override (optional)
                    <Input value={agent.model} onChange={(e) => setAgent({ ...agent, model: e.target.value })} onBlur={() => void saveAgent({ model: agent.model })} placeholder="default from Kuro Code settings" className="mt-1 h-8 text-xs" />
                  </label>
                </div>
              )}

              {agent.provider === 'custom' && (
                <div className="space-y-2 rounded-xl border border-[#303D59] bg-[#111522] p-3">
                  <label className="block text-[11px] text-[#98A9C4]">Base URL
                    <Input value={agent.baseUrl} onChange={(e) => setAgent({ ...agent, baseUrl: e.target.value })} onBlur={() => void saveAgent({ baseUrl: agent.baseUrl })} placeholder="https://api.openai.com/v1" className="mt-1 h-8 text-xs" />
                  </label>
                  <label className="block text-[11px] text-[#98A9C4]">API key (optional)
                    <Input type="password" value={agent.apiKey} onChange={(e) => setAgent({ ...agent, apiKey: e.target.value })} onBlur={() => void saveAgent({ apiKey: agent.apiKey })} placeholder="sk-…" className="mt-1 h-8 text-xs" />
                  </label>
                  <label className="block text-[11px] text-[#98A9C4]">Model
                    <Input value={agent.model} onChange={(e) => setAgent({ ...agent, model: e.target.value })} onBlur={() => void saveAgent({ model: agent.model })} placeholder="gpt-4o-mini" className="mt-1 h-8 text-xs" />
                  </label>
                  {models.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {models.slice(0, 24).map((m) => (
                        <button key={m} onClick={() => void saveAgent({ model: m })}
                          className={cn('rounded-full border px-2.5 py-1 text-[10px]', agent.model === m ? 'border-[#536684] bg-[#536684]/25 text-[#DCE3EF]' : 'border-[#303D59] text-[#98A9C4] hover:border-[#536684]')}>{m}</button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                <Button size="sm" variant="glow" disabled={testing} onClick={() => void runTest()}>
                  {testing ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}Test connection
                </Button>
                {testResult && (
                  <span className={cn('flex items-center gap-1 text-[11px]', testResult.ok ? 'text-[#8fd6b4]' : 'text-[#e8a0a0]')}>
                    {testResult.ok ? <Check className="size-3" /> : <TriangleAlert className="size-3" />}
                    {testResult.ok ? `Model replied: "${testResult.detail}"` : testResult.detail}
                  </span>
                )}
              </div>
              {health && !health.ok && health.action === 'switch-k3' && (
                <Button size="sm" variant="elev" onClick={() => void chooseProvider('k3')}>Switch to K3 CLI</Button>
              )}
            </>
          )}

          {tab === 'mic' && (
            <>
              <div className="space-y-2 rounded-xl border border-[#303D59] bg-[#111522] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-[#98A9C4]">Input device</span>
                  <Button variant="ghost" size="sm" className="h-7" onClick={() => { setMicBusy(true); void listMicrophones().then(setMics).finally(() => setMicBusy(false)); }}>
                    {micBusy ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}Refresh
                  </Button>
                </div>
                <select
                  value={voice.micDeviceId}
                  onChange={(e) => void saveVoice({ micDeviceId: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[#303D59] bg-[#111522] px-3 text-sm text-[#DCE3EF]"
                >
                  <option value="">System default microphone</option>
                  {mics.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
                {mics.length === 0 && !micBusy && <p className="text-[11px] text-[#536684]">No labelled devices yet. Jarvis asked Windows for mic access; allow it in Settings → Privacy → Microphone if nothing appears.</p>}
                <p className="text-[10px] text-[#536684]">Jarvis records raw PCM in the renderer (Web Audio) and transcribes locally with faster-whisper <span className="font-mono">{voice.sttModel}</span>. No browser speech recognition is used.</p>
              </div>

              <div className="space-y-2 rounded-xl border border-[#303D59] bg-[#111522] p-3">
                <div className="flex items-center justify-between text-xs text-[#98A9C4]"><span>Auto-speak in Voice Mode</span><Switch checked={voice.autoSpeak} onCheckedChange={(v) => void saveVoice({ autoSpeak: v })} /></div>
                <label className="block text-[11px] text-[#98A9C4]">Whisper model
                  <Input value={voice.sttModel} onChange={(e) => setVoice({ ...voice, sttModel: e.target.value })} onBlur={() => void saveVoice({ sttModel: voice.sttModel })} placeholder="large-v3-turbo" className="mt-1 h-8 text-xs" />
                </label>
                <label className="block text-[11px] text-[#98A9C4]">TTS voice
                  <Input value={voice.ttsVoice} onChange={(e) => setVoice({ ...voice, ttsVoice: e.target.value })} onBlur={() => void saveVoice({ ttsVoice: voice.ttsVoice })} placeholder="en-US-GuyNeural" className="mt-1 h-8 text-xs" />
                </label>
              </div>
            </>
          )}

          {tab === 'orb' && (
            <OrbThemePicker theme={config.orbTheme} onChange={(t) => { onConfigChange({ orbTheme: t }); void jarvis.providerSet({ orbTheme: t }); }} />
          )}

          {tab === 'updates' && (
            <div className="space-y-3 rounded-xl border border-[#303D59] bg-[#111522] p-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm text-[#DCE3EF]">Jarvis v{update?.current || '…'}</div>
                  <div className="text-[11px] text-[#98A9C4]">{update?.status === 'available' || update?.status === 'downloading' || update?.status === 'ready' ? `Latest: v${update.latest}` : 'Updates are pulled from GitHub releases.'}</div>
                </div>
                <Badge tone={update?.status === 'available' ? 'warn' : update?.status === 'error' ? 'bad' : update?.status === 'up-to-date' || update?.status === 'ready' ? 'good' : 'muted'}>
                  {update?.status === 'checking' ? 'Checking…' : update?.status === 'available' ? 'Update available' : update?.status === 'downloading' ? 'Downloading' : update?.status === 'ready' || update?.status === 'installing' ? 'Installing' : update?.status === 'up-to-date' ? 'Up to date' : update?.status === 'error' ? 'Error' : 'Idle'}
                </Badge>
              </div>
              {update?.message && <p className="text-[11px] text-[#98A9C4]">{update.message}</p>}
              {update?.status === 'downloading' && (
                <div className="h-2 overflow-hidden rounded-full bg-[#1E263B]"><div className="h-full rounded-full bg-gradient-to-r from-[#536684] to-[#DCE3EF] transition-all" style={{ width: `${update.progress}%` }} /></div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="elev" onClick={() => void checkUpdate()} disabled={update?.status === 'checking' || update?.status === 'downloading'}>
                  {update?.status === 'checking' ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}Check for updates
                </Button>
                {(update?.status === 'available') && (
                  <Button size="sm" variant="glow" onClick={() => void installUpdate()}><Download className="size-3" />Update now</Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => void jarvis.updateOpenPage()}><ExternalLink className="size-3" />Release page</Button>
              </div>
              {update?.notes && <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-[#303D59] bg-[#1E263B] p-2 font-mono text-[10px] text-[#98A9C4]">{update.notes}</pre>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
