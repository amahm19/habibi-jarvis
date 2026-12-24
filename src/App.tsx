import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanelLeft, PanelRight, Minimize2, Volume2, Video, Sparkles, Maximize2, Settings, Download, MessageSquare, AudioLines, Square, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { jarvis, isDesktop, type ChatMessage, type TelemetrySample, type ApprovalRequest, type AppMode, type ToolStep, type JarvisConfig, type ProviderHealth, type UpdateInfo } from '@/lib/bridge';
import { getOrb, ORBS, useAudioLevel, type OrbId } from '@/orbs';
import { AuroraStrip } from '@/components/hud/AuroraStrip';
import { TelemetryPanel } from '@/components/hud/TelemetryPanel';
import { ToolStepper } from '@/components/hud/ToolStepper';
import { FrequencyWave } from '@/components/hud/FrequencyWave';
import { ProviderPill } from '@/components/hud/ProviderPill';
import { SettingsModal } from '@/components/settings/SettingsModal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { startPcmRecorder, type VoiceRecorder } from '@/lib/recorder';
import { audioErrorMessage } from '@/orbs/lib/use-audio-level';

export type AgentState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error' | 'disabled';

const STATE_LABEL: Record<AgentState, string> = {
  idle: 'Ready', connecting: 'Connecting', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', error: 'Error', disabled: 'Disabled',
};

export default function AppRoot() {
  return (
    <TooltipProvider delayDuration={200}>
      <App />
    </TooltipProvider>
  );
}

function App() {
  const [mode, setMode] = useState<AppMode>('full');
  const [orbId, setOrbId] = useState<OrbId>('nebula');
  const [orbTheme, setOrbTheme] = useState({ colorFrom: '#536684', colorTo: '#DCE3EF' });
  const [interactionMode, setInteractionMode] = useState<'voice' | 'chat'>('chat');
  const [agentState, setAgentState] = useState<AgentState>('idle');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [telemetryOpen, setTelemetryOpen] = useState(true);
  const [telemetry, setTelemetry] = useState<TelemetrySample | null>(null);
  const [focused, setFocused] = useState<{ title: string; app: string }>({ title: '…', app: '' });
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [screenControl, setScreenControl] = useState<'off' | 'ask' | 'auto'>('ask');
  const [pushToTalk, setPushToTalk] = useState(false);
  const [ttsLevel, setTtsLevel] = useState(0);
  const [streamText, setStreamText] = useState('');
  const [steps, setSteps] = useState<ToolStep[]>([]);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [k3, setK3] = useState<{ installed: boolean; path: string; process?: string }>({ installed: false, path: '' });
  const [health, setHealth] = useState<ProviderHealth | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [settingsTab, setSettingsTab] = useState<'providers' | 'mic' | 'orb' | 'updates' | null>(null);
  const [micDeviceId, setMicDeviceId] = useState('');
  const [recording, setRecording] = useState(false);
  const streamRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<ToolStep[]>([]);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const togglePushToTalkRef = useRef<() => void>(() => {});

  const Orb = useMemo(() => getOrb(orbId), [orbId]);
  const { levelRef, error: micError } = useAudioLevel(pushToTalk || recording || agentState === 'listening', 0.15, micDeviceId);

  // ===== config load =====
  useEffect(() => {
    void jarvis.providerGetAll().then((cfg: JarvisConfig) => {
      setOrbId((cfg.orb as OrbId) ?? 'nebula');
      if (cfg.orbTheme?.colorFrom) setOrbTheme(cfg.orbTheme);
      setInteractionMode(cfg.interactionMode ?? 'chat');
      setAutoSpeak(cfg.voice.autoSpeak);
      setMicDeviceId(cfg.voice.micDeviceId ?? '');
    }).catch(() => {});
    void jarvis.getMode().then(setMode);
    void jarvis.getTelemetry().then(setTelemetry);
    void jarvis.getFocusedWindow().then(setFocused);
    void jarvis.getApprovals().then(setApprovals);
    void jarvis.getScreenControl().then((s) => setScreenControl(s.mode));
    void jarvis.k3Status().then(setK3);
    void jarvis.updateState().then(setUpdate).catch(() => {});
    void jarvis.providerHealth().then(setHealth).catch(() => {});
  }, []);

  // ===== ipc wiring =====
  useEffect(() => {
    const unT = jarvis.onTelemetry(setTelemetry);
    const unHot = jarvis.onHotkey((hk) => {
      if (hk === 'push-to-talk') togglePushToTalkRef.current();
      else void jarvis.toggleMode().then(setMode);
    });
    const unMode = jarvis.onModeChanged(setMode);
    const unApp = jarvis.onNewApproval((a) => setApprovals((prev) => [...prev, a]));
    const unKill = jarvis.onKilled(() => { setAgentState('idle'); setSteps([]); });
    const unTts = jarvis.onTtsLevel(setTtsLevel);
    const unHealth = jarvis.onProviderHealth(setHealth);
    const unUpdate = jarvis.onUpdateState(setUpdate);
    const unAgent = jarvis.onAgentEvent((ev) => {
      const { type, data } = ev as { type: string; data: unknown };
      if (type === 'state') setAgentState(data as AgentState);
      else if (type === 'content') setStreamText(String(data));
      else if (type === 'steps') setSteps(data as ToolStep[]);
      else if (type === 'done') {
        setAgentState('idle');
        setStreamText((prev) => {
          if (prev) setMessages((m) => [...m, { id: `a_${Date.now()}`, role: 'assistant', content: prev, steps: stepsRef.current, createdAt: Date.now() }]);
          return '';
        });
        setSteps([]);
      }
      else if (type === 'error') {
        setAgentState('error');
        setStreamText('');
        setMessages((m) => [...m, { id: `e_${Date.now()}`, role: 'assistant', content: `⚠ ${String(data)}`, createdAt: Date.now() }]);
      }
    });
    return () => { unT(); unHot(); unMode(); unApp(); unKill(); unTts(); unHealth(); unUpdate(); unAgent(); };
  }, []);

  useEffect(() => { stepsRef.current = steps; }, [steps]);
  useEffect(() => { streamRef.current?.scrollTo({ top: streamRef.current.scrollHeight }); }, [messages, streamText, steps]);

  // ===== config patches =====
  const patchConfig = useCallback((patch: Partial<JarvisConfig>) => {
    if (patch.orbTheme) setOrbTheme(patch.orbTheme);
    if (patch.interactionMode) setInteractionMode(patch.interactionMode);
    if (patch.voice?.autoSpeak != null) setAutoSpeak(patch.voice.autoSpeak);
    if (patch.voice?.micDeviceId != null) setMicDeviceId(patch.voice.micDeviceId);
    if (patch.orb) setOrbId(patch.orb as OrbId);
    void jarvis.providerSet(patch).catch(() => {});
  }, []);

  // ===== send / voice capture =====
  const submit = useCallback(async (text: string) => {
    if (!text.trim()) return;
    setMessages((m) => [...m, { id: `u_${Date.now()}`, role: 'user', content: text, createdAt: Date.now() }]);
    setInput('');
    setStreamText('');
    setSteps([]);
    setAgentState('thinking');
    await jarvis.runAgent(text);
  }, []);

  const stopRecording = useCallback(async () => {
    const rec = recorderRef.current;
    recorderRef.current = null;
    setRecording(false);
    setPushToTalk(false);
    if (!rec) return;
    const wav = await rec.stop().catch(() => null);
    if (!wav) { setAgentState('idle'); return; }
    setAgentState('thinking');
    try {
      const { text } = await jarvis.sttTranscribe(wav);
      if (text?.trim()) await submit(text.trim());
      else setAgentState('idle');
    } catch {
      setAgentState('error');
      setMessages((m) => [...m, { id: `e_${Date.now()}`, role: 'assistant', content: '⚠ Transcription failed — check that faster-whisper is installed (python -m pip install faster-whisper).', createdAt: Date.now() }]);
    }
  }, [submit]);

  const startRecording = useCallback(() => {
    if (recorderRef.current) return;
    setAgentState('listening');
    setPushToTalk(true);
    void startPcmRecorder(micDeviceId).then((rec) => {
      recorderRef.current = rec;
      setRecording(true);
    }).catch(() => {
      setAgentState('error');
      setPushToTalk(false);
      setMessages((m) => [...m, { id: `e_${Date.now()}`, role: 'assistant', content: '⚠ Microphone unavailable. Open Settings → Microphone to pick a device or grant access.', createdAt: Date.now() }]);
    });
  }, [micDeviceId]);

  const togglePushToTalk = useCallback(() => {
    if (recorderRef.current) void stopRecording();
    else startRecording();
  }, [startRecording, stopRecording]);
  useEffect(() => { togglePushToTalkRef.current = togglePushToTalk; }, [togglePushToTalk]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(input); }
  };

  const resolveApproval = async (id: string, allow: boolean) => {
    await jarvis.resolveApproval(id, allow);
    setApprovals((prev) => prev.filter((a) => a.id !== id));
  };

  const cycleScreenControl = async () => {
    const order = ['off', 'ask', 'auto'] as const;
    const next = order[(order.indexOf(screenControl) + 1) % 3];
    setScreenControl(next);
    await jarvis.setScreenControl(next);
  };

  const speakText = useCallback(async (text: string) => {
    setAgentState('speaking');
    try { await jarvis.ttsSpeak(text); } catch { /* ignore */ }
    setAgentState('idle');
  }, []);

  const stopSpeaking = useCallback(() => { void jarvis.ttsStop(); setTtsLevel(0); setAgentState('idle'); }, []);

  // ===== pill mode =====
  if (mode === 'pill') return <PillView setMode={setMode} orbId={orbId} setOrbId={setOrbId} agentState={agentState} levelRef={levelRef} ttsLevel={ttsLevel} streamText={streamText} theme={orbTheme} micError={micError} onOpenMicSettings={() => setSettingsTab('mic')} />;

  const isVoice = interactionMode === 'voice';

  return (
    <div className="flex h-full flex-col bg-[#111522] text-[#DCE3EF] overflow-hidden rounded-xl border border-[#303D59]">
      <AuroraStrip state={agentState} />
      {/* top hud bar */}
      <div className="flex h-12 items-center gap-2 border-b border-[#303D59] bg-[#1E263B] px-3 app-drag">
        <div className="flex items-center gap-2 app-no-drag">
          <Sparkles className="size-4 text-[#536684]" />
          <span className="text-sm font-semibold glow-text">JARVIS</span>
          <Badge tone={agentState === 'error' ? 'bad' : agentState === 'speaking' ? 'good' : 'glow'}>{STATE_LABEL[agentState]}</Badge>
        </div>
        <div className="flex-1" />
        <ProviderPill health={health} onOpenSettings={() => setSettingsTab('providers')} onHealth={setHealth} />
        {/* Voice / Chat toggle pill */}
        <div className="flex items-center rounded-lg border border-[#303D59] bg-[#111522] p-0.5 app-no-drag" role="tablist" aria-label="Interaction mode">
          {([['voice', AudioLines, 'Voice'], ['chat', MessageSquare, 'Chat']] as const).map(([m, Icon, label]) => (
            <button
              key={m}
              role="tab"
              aria-selected={interactionMode === m}
              onClick={() => patchConfig({ interactionMode: m })}
              className={cn('flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                interactionMode === m ? 'bg-[#536684] text-[#111522]' : 'text-[#98A9C4] hover:text-[#DCE3EF]')}
            ><Icon className="size-3.5" />{label}</button>
          ))}
        </div>
        {/* orb switcher */}
        <div className="flex items-center gap-1 rounded-lg border border-[#303D59] bg-[#111522] p-1 app-no-drag">
          {ORBS.map((o) => (
            <Tooltip key={o.id}>
              <TooltipTrigger asChild>
                <button
                  onClick={() => patchConfig({ orb: o.id })}
                  className={cn('rounded-md px-2 py-1 text-[11px] font-medium transition-colors', orbId === o.id ? 'bg-[#536684] text-[#111522]' : 'text-[#98A9C4] hover:text-[#DCE3EF]')}
                >{o.name}</button>
              </TooltipTrigger>
              <TooltipContent>{o.kind}</TooltipContent>
            </Tooltip>
          ))}
        </div>
        {/* orb color customizer trigger */}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={() => setSettingsTab('orb')}
              className="size-7 shrink-0 rounded-full border border-[#303D59] app-no-drag hover:border-[#536684]"
              style={{ background: `linear-gradient(135deg, ${orbTheme.colorFrom}, ${orbTheme.colorTo})` }}
              title="Orb colors"
            />
          </TooltipTrigger>
          <TooltipContent>Orb color customizer</TooltipContent>
        </Tooltip>
        <div className="flex-1" />
        <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={() => setSidebarOpen((v) => !v)}><PanelLeft className={cn('size-4', !sidebarOpen && 'opacity-40')} /></Button></TooltipTrigger><TooltipContent>Sessions</TooltipContent></Tooltip>
        <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={() => setTelemetryOpen((v) => !v)}><PanelRight className={cn('size-4', !telemetryOpen && 'opacity-40')} /></Button></TooltipTrigger><TooltipContent>Telemetry</TooltipContent></Tooltip>
        <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={() => setSettingsTab('providers')}><Settings className="size-4" /></Button></TooltipTrigger><TooltipContent>Settings</TooltipContent></Tooltip>
        {update?.status === 'available' && (
          <Tooltip><TooltipTrigger asChild><Button variant="elev" size="sm" className="h-7 border-[#8a6d1f] text-[#e8c96a]" onClick={() => setSettingsTab('updates')}><Download className="size-3.5" />v{update.latest}</Button></TooltipTrigger><TooltipContent>Update available — click to install</TooltipContent></Tooltip>
        )}
        <Tooltip><TooltipTrigger asChild><Button variant="elev" size="sm" onClick={async () => setMode(await jarvis.toggleMode())}><Minimize2 className="size-4" />Pill mode</Button></TooltipTrigger><TooltipContent>Switch to floating pill (Alt+Space)</TooltipContent></Tooltip>
      </div>

      {/* body */}
      <div className="flex min-h-0 flex-1">
        {/* left sidebar */}
        {sidebarOpen && (
          <div className="flex w-60 shrink-0 flex-col border-r border-[#303D59] bg-[#1E263B]">
            <div className="flex items-center gap-2 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[#98A9C4]">Sessions</div>
            <div className="flex-1 space-y-1 overflow-y-auto px-2">
              <div className="rounded-lg border border-[#536684] bg-[#111522] px-3 py-2 text-sm">Current session<span className="block text-[11px] text-[#536684]">{messages.length} messages</span></div>
              <div className="rounded-lg px-3 py-2 text-sm text-[#536684]">No other sessions</div>
            </div>
            <div className="border-t border-[#303D59] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#98A9C4]"><span className="flex items-center gap-1.5"><Volume2 className="size-3.5" />Auto-speak</span><Switch checked={autoSpeak} onCheckedChange={(v) => patchConfig({ voice: { autoSpeak: v } as JarvisConfig['voice'] })} /></div>
              <div className="flex items-center justify-between text-xs text-[#98A9C4]"><span className="flex items-center gap-1.5"><Video className="size-3.5" />Remotion</span><Badge tone="muted">ready</Badge></div>
              {k3.installed && <div className="flex items-center justify-between text-xs text-[#98A9C4]"><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-emerald-400" />{k3.process ?? 'Kuro Code'} coding</span><Badge tone="good">default</Badge></div>}
              <div className="text-[10px] text-[#536684]">{isDesktop ? 'Desktop bridge connected' : 'Browser mode (no native bridge)'}</div>
            </div>
          </div>
        )}

        {/* center: voice mode OR chat mode */}
        {isVoice ? (
          <VoiceStage
            orb={<Orb state={agentState} size={260} colorFrom={orbTheme.colorFrom} colorTo={orbTheme.colorTo} levelRef={levelRef} />}
            agentState={agentState}
            streamText={streamText}
            messages={messages}
            levelRef={levelRef}
            ttsLevel={ttsLevel}
            orbId={orbId}
            theme={orbTheme}
            input={input}
            setInput={setInput}
            onKeyDown={onKeyDown}
            onSubmit={() => void submit(input)}
            pushToTalk={pushToTalk || recording}
            onTogglePushToTalk={togglePushToTalk}
            micError={micError}
            onOpenMicSettings={() => setSettingsTab('mic')}
            onStopSpeaking={stopSpeaking}
          />
        ) : (
          <div className="flex min-w-0 flex-1 flex-col">
            <div ref={streamRef} className="flex-1 overflow-y-auto p-6">
              {messages.length === 0 && !streamText && (
                <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
                  <div className="relative">
                    <Orb state={agentState} size={200} colorFrom={orbTheme.colorFrom} colorTo={orbTheme.colorTo} levelRef={levelRef} />
                  </div>
                  <div>
                    <h1 className="text-2xl font-semibold glow-text">Jarvis at your service</h1>
                    <p className="mt-2 max-w-md text-sm text-[#98A9C4]">Ask me to control your Windows desktop, capture the screen, run commands, or build a Remotion video. Hold <kbd className="rounded border border-[#303D59] bg-[#1E263B] px-1.5 py-0.5 text-[10px]">Alt+Shift+J</kbd> to talk, or switch to Voice mode for the full voice loop.</p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {['What is on my screen?', 'Open Spotify and play focus', 'Make a 8s YouTube intro video', 'Show CPU and memory'].map((s) => (
                      <button key={s} onClick={() => void submit(s)} className="rounded-full border border-[#303D59] bg-[#1E263B] px-3 py-1.5 text-xs text-[#98A9C4] hover:border-[#536684] hover:text-[#DCE3EF]">{s}</button>
                    ))}
                  </div>
                  {k3.installed && (
                    <button onClick={() => void jarvis.k3Open()} className="flex items-center gap-2 rounded-full border border-[#536684]/50 bg-[#536684]/10 px-3 py-1.5 text-xs text-[#98A9C4] hover:border-[#536684] hover:text-[#DCE3EF]">
                      <span className="size-1.5 rounded-full bg-emerald-400" />{k3.process ?? 'Kuro Code'} is your default coding agent - say "fix this bug" and I route it there
                    </button>
                  )}
                </div>
              )}
              {messages.map((m) => (
                <div key={m.id} className={cn('mb-6 flex gap-3', m.role === 'user' && 'justify-end')}>
                  {m.role === 'assistant' && <div className="mt-1 size-7 shrink-0 rounded-full" style={{ background: `linear-gradient(135deg, ${orbTheme.colorFrom}, ${orbTheme.colorTo})` }} />}
                  <div className={cn('max-w-[75%] rounded-2xl px-4 py-3 text-sm', m.role === 'user' ? 'border border-[#536684] bg-[#536684]/20' : 'border border-[#303D59] bg-[#1E263B]')}>
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {m.steps && m.steps.length > 0 && <ToolStepper steps={m.steps} />}
                    {m.role === 'assistant' && (
                      <button
                        onClick={() => void speakText(m.content)}
                        className="mt-2 flex items-center gap-1 text-[10px] text-[#536684] hover:text-[#DCE3EF]"
                        title="Read this message aloud"
                      ><Volume2 className="size-3" />Read aloud</button>
                    )}
                  </div>
                </div>
              ))}
              {(streamText || steps.length > 0) && (
                <div className="mb-6 flex gap-3">
                  <div className="mt-1 size-7 shrink-0 animate-pulse rounded-full" style={{ background: `linear-gradient(135deg, ${orbTheme.colorFrom}, ${orbTheme.colorTo})` }} />
                  <div className="max-w-[75%] flex-1 rounded-2xl border border-[#303D59] bg-[#1E263B] px-4 py-3 text-sm">
                    {streamText && <p className="whitespace-pre-wrap">{streamText}{agentState === 'thinking' && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-[#DCE3EF] align-middle" />}</p>}
                    {steps.length > 0 && <ToolStepper steps={steps} />}
                  </div>
                </div>
              )}
            </div>
            <FrequencyWave levelRef={levelRef} ttsLevel={ttsLevel} state={agentState} orbId={orbId} colorFrom={orbTheme.colorFrom} colorTo={orbTheme.colorTo} input={input} setInput={setInput} onKeyDown={onKeyDown} onSubmit={() => void submit(input)} pushToTalk={pushToTalk || recording} onTogglePushToTalk={togglePushToTalk} micError={micError} onOpenSettings={() => setSettingsTab('mic')} />
          </div>
        )}

        {/* right telemetry */}
        {telemetryOpen && (
          <TelemetryPanel telemetry={telemetry} focused={focused} approvals={approvals} onResolve={resolveApproval} screenControl={screenControl} onCycleScreenControl={cycleScreenControl} steps={steps} />
        )}
      </div>

      {settingsTab && (
        <SettingsModal
          tab={settingsTab}
          onClose={() => setSettingsTab(null)}
          config={{ agent: { provider: health?.provider ?? 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: '', model: '', temperature: 0.4 }, voice: { sttModel: 'large-v3-turbo', ttsProvider: 'edge', ttsVoice: 'en-US-GuyNeural', rate: 1, autoSpeak, micDeviceId }, orb: orbId, orbTheme, interactionMode }}
          onConfigChange={patchConfig}
          health={health}
          onHealth={setHealth}
          update={update}
          onUpdate={setUpdate}
        />
      )}
    </div>
  );
}

// ===== voice mode stage: large orb + live captions + auto-TTS =====
function VoiceStage({ orb, agentState, streamText, messages, levelRef, ttsLevel, orbId, theme, input, setInput, onKeyDown, onSubmit, pushToTalk, onTogglePushToTalk, micError, onOpenMicSettings, onStopSpeaking }: {
  orb: React.ReactNode;
  agentState: AgentState;
  streamText: string;
  messages: ChatMessage[];
  levelRef: React.RefObject<number>;
  ttsLevel: number;
  orbId: string;
  theme: { colorFrom: string; colorTo: string };
  input: string;
  setInput: (v: string) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onSubmit: () => void;
  pushToTalk: boolean;
  onTogglePushToTalk: () => void;
  micError: string | null;
  onOpenMicSettings: () => void;
  onStopSpeaking: () => void;
}) {
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const caption = agentState === 'speaking' ? (lastAssistant?.content ?? streamText) : (agentState === 'thinking' ? streamText : streamText);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="relative flex flex-1 flex-col items-center justify-center gap-7 overflow-y-auto p-8">
        {orb}
        <div className="text-center">
          <div className={cn('text-lg font-medium', agentState === 'speaking' ? 'glow-text' : 'text-[#DCE3EF]')}>{STATE_LABEL[agentState]}</div>
          <div className="mx-auto mt-1.5 max-w-xl text-xs text-[#98A9C4]">
            {agentState === 'speaking' ? 'Speaking — click the square to interrupt' : pushToTalk ? 'Listening… speak now, click the mic again to send' : 'Click the mic (or hold Alt+Shift+J) and ask'}
          </div>
        </div>
        {caption && (
          <div className="max-w-xl rounded-2xl border border-[#303D59] bg-[#1E263B]/80 px-5 py-3 text-center text-sm text-[#DCE3EF]">
            <p className="line-clamp-6 whitespace-pre-wrap">{caption}</p>
            {agentState === 'speaking' && (
              <button onClick={onStopSpeaking} className="mx-auto mt-2 flex items-center gap-1 text-[11px] text-[#98A9C4] hover:text-[#DCE3EF]"><Square className="size-3" />Stop</button>
            )}
          </div>
        )}
      </div>
      <FrequencyWave levelRef={levelRef} ttsLevel={ttsLevel} state={agentState} orbId={orbId} colorFrom={theme.colorFrom} colorTo={theme.colorTo} input={input} setInput={setInput} onKeyDown={onKeyDown} onSubmit={onSubmit} pushToTalk={pushToTalk} onTogglePushToTalk={onTogglePushToTalk} micError={micError} onOpenSettings={onOpenMicSettings} />
    </div>
  );
}

// ===== floating pill mode =====
function PillView({ setMode, orbId, setOrbId, agentState, levelRef, ttsLevel, streamText, theme, onOpenMicSettings, micError }: {
  setMode: (m: AppMode) => void; orbId: OrbId; setOrbId: (o: OrbId) => void;
  agentState: AgentState; levelRef: React.RefObject<number>; ttsLevel: number; streamText: string;
  theme: { colorFrom: string; colorTo: string };
  onOpenMicSettings?: () => void;
  micError?: string | null;
}) {
  const Orb = getOrb(orbId);
  const dragRef = useRef<HTMLDivElement>(null);
  useEffect(() => { document.body.classList.add('app-pill-mode'); return () => document.body.classList.remove('app-pill-mode'); }, []);
  const [cycle, setCycle] = useState(0);
  const orbIds: OrbId[] = ['nebula', 'particles', 'halo', 'mercury', 'grain', 'aura'];
  const failed = agentState === 'error';
  return (
    <div ref={dragRef} className="flex h-full items-center gap-3 rounded-[18px] border border-[#303D59] bg-[#1E263B]/95 px-3 shadow-2xl backdrop-blur-xl" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      onDoubleClick={(e) => {
        // double-click anywhere on the pill (except buttons) restores the full window
        if ((e.target as HTMLElement).closest('button')) return;
        void jarvis.setMode('full').then(() => setMode('full'));
      }}    >
      <div className="app-no-drag" onDoubleClick={() => setCycle((c) => c + 1)} onClick={() => { if (cycle > 0) { setOrbId(orbIds[(orbIds.indexOf(orbId) + 1) % orbIds.length]); setCycle(0); } }}>
        <Orb state={agentState} size={56} colorFrom={theme.colorFrom} colorTo={theme.colorTo} levelRef={levelRef} />
      </div>
      <div className="min-w-0 flex-1 app-no-drag">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[#DCE3EF]">JARVIS</span>
          <span className="text-[10px] text-[#98A9C4]">{STATE_LABEL[agentState]}</span>
        </div>
        <div className="mt-1 truncate text-[11px] text-[#98A9C4]">{streamText || (failed ? 'Last request failed — reopen Jarvis to see the error' : 'Running quietly in the background')}</div>
        {micError && onOpenMicSettings && (
          <button onClick={onOpenMicSettings} className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-[#e8a0a0] hover:text-[#DCE3EF]" title={audioErrorMessage(micError)}>
            <TriangleAlert className="size-3 shrink-0" />Mic unavailable — open settings
          </button>
        )}
        <div className="mt-1"><FrequencyWave mini levelRef={levelRef} ttsLevel={ttsLevel} state={agentState} colorFrom={theme.colorFrom} colorTo={theme.colorTo} /></div>
      </div>
      <div className="flex items-center gap-1 app-no-drag">
        <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="size-7" onClick={async () => setMode(await jarvis.toggleMode())}><Maximize2 className="size-3.5" /></Button></TooltipTrigger><TooltipContent>Expand (Alt+Space)</TooltipContent></Tooltip>
      </div>
    </div>
  );
}
