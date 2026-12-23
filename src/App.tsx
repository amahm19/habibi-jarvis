import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanelLeft, PanelRight, Mic, MicOff, Send, Minimize2, Square, Radio, Cpu, MemoryStick, Monitor, ShieldCheck, ShieldAlert, Check, X, Sparkles, ChevronDown, ChevronRight, Circle, Loader2, Video, Volume2, Zap, AppWindow, Layers, Maximize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { jarvis, isDesktop, type ChatMessage, type TelemetrySample, type ApprovalRequest, type AppMode, type ToolStep } from '@/lib/bridge';
import { getOrb, ORBS, useAudioLevel, type OrbId } from '@/orbs';
import { OrbPill } from '@/components/orbs/OrbPill';
import { AuroraStrip } from '@/components/hud/AuroraStrip';
import { TelemetryPanel } from '@/components/hud/TelemetryPanel';
import { ToolStepper } from '@/components/hud/ToolStepper';
import { FrequencyWave } from '@/components/hud/FrequencyWave';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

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
  const [k3, setK3] = useState<{ installed: boolean; path: string }>({ installed: false, path: '' });
  const streamRef = useRef<HTMLDivElement>(null);
  const recordingRef = useRef(false);
  const mediaRef = useRef<MediaRecorder | null>(null);

  const Orb = useMemo(() => getOrb(orbId), [orbId]);
  const { levelRef, error: micError } = useAudioLevel(pushToTalk || agentState === 'listening');

  // ===== ipc wiring =====
  useEffect(() => {
    void jarvis.getMode().then(setMode);
    void jarvis.getTelemetry().then(setTelemetry);
    void jarvis.getFocusedWindow().then(setFocused);
    void jarvis.getApprovals().then(setApprovals);
    void jarvis.getScreenControl().then((s) => setScreenControl(s.mode));
    void jarvis.k3Status().then(setK3);
    const unT = jarvis.onTelemetry(setTelemetry);
    const unHot = jarvis.onHotkey((hk) => {
      if (hk === 'push-to-talk') togglePushToTalk();
      else void jarvis.toggleMode().then(setMode);
    });
    const unApp = jarvis.onNewApproval((a) => setApprovals((prev) => [...prev, a]));
    const unKill = jarvis.onKilled(() => { setAgentState('idle'); setSteps([]); });
    const unTts = jarvis.onTtsLevel(setTtsLevel);
    const unAgent = jarvis.onAgentEvent((ev) => {
      const { type, data } = ev as { type: string; data: unknown };
      if (type === 'state') setAgentState(data as AgentState);
      else if (type === 'content') setStreamText(String(data));
      else if (type === 'steps') setSteps(data as ToolStep[]);
      else if (type === 'done') {
        setAgentState('idle');
        setStreamText((prev) => { if (prev) setMessages((m) => [...m, { id: `a_${Date.now()}`, role: 'assistant', content: prev, steps: stepsRef.current, createdAt: Date.now() }]); return ''; });
        setSteps([]);
      }
      else if (type === 'error') { setAgentState('error'); setStreamText((prev) => prev || `Error: ${String(data)}`); }
      else if (type === 'screen-control') { /* handled by direct call */ }
    });
    return () => { unT(); unHot(); unApp(); unKill(); unTts(); unAgent(); };
  }, []);

  const stepsRef = useRef<ToolStep[]>([]);
  useEffect(() => { stepsRef.current = steps; }, [steps]);

  useEffect(() => { streamRef.current?.scrollTo({ top: streamRef.current.scrollHeight }); }, [messages, streamText, steps]);

  // ===== voice =====
  const togglePushToTalk = useCallback(() => {
    setPushToTalk((prev) => {
      const next = !prev;
      if (next) {
        setAgentState('listening');
        void navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
          mediaRef.current = new MediaRecorder(stream);
          const chunks: Blob[] = [];
          mediaRef.current.ondataavailable = (e) => chunks.push(e.data);
          mediaRef.current.onstop = async () => {
            const blob = new Blob(chunks, { type: 'audio/webm' });
            const b64 = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(blob); });
            setAgentState('thinking');
            try {
              const { text } = await jarvis.sttTranscribe(b64);
              if (text) void submit(text);
              else setAgentState('idle');
            } catch { setAgentState('error'); }
          };
          mediaRef.current.start();
        }).catch(() => setAgentState('error'));
      } else {
        mediaRef.current?.stop();
        mediaRef.current?.stream.getTracks().forEach((t) => t.stop());
      }
      return next;
    });
  }, []);

  const submit = useCallback(async (text: string) => {
    if (!text.trim()) return;
    setMessages((m) => [...m, { id: `u_${Date.now()}`, role: 'user', content: text, createdAt: Date.now() }]);
    setInput('');
    setStreamText('');
    setSteps([]);
    setAgentState('thinking');
    await jarvis.runAgent(text);
  }, []);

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

  // ===== pill mode =====
  if (mode === 'pill') return <PillView mode={mode} setMode={setMode} orbId={orbId} setOrbId={setOrbId} agentState={agentState} levelRef={levelRef} ttsLevel={ttsLevel} streamText={streamText} />;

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
          {/* orb switcher */}
          <div className="flex items-center gap-1 rounded-lg border border-[#303D59] bg-[#111522] p-1 app-no-drag">
            {ORBS.map((o) => (
              <Tooltip key={o.id}>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => setOrbId(o.id)}
                    className={cn('rounded-md px-2 py-1 text-[11px] font-medium transition-colors', orbId === o.id ? 'bg-[#536684] text-[#111522]' : 'text-[#98A9C4] hover:text-[#DCE3EF]')}
                  >{o.name}</button>
                </TooltipTrigger>
                <TooltipContent>{o.kind}</TooltipContent>
              </Tooltip>
            ))}
          </div>
          <div className="flex-1" />
          <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={() => setSidebarOpen((v) => !v)}><PanelLeft className={cn('size-4', !sidebarOpen && 'opacity-40')} /></Button></TooltipTrigger><TooltipContent>Sessions</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={() => setTelemetryOpen((v) => !v)}><PanelRight className={cn('size-4', !telemetryOpen && 'opacity-40')} /></Button></TooltipTrigger><TooltipContent>Telemetry</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><Button variant="elev" size="sm" onClick={async () => setMode(await jarvis.toggleMode())}><Minimize2 className="size-4" />Pill mode</Button></TooltipTrigger><TooltipContent>Switch to floating pill (Alt+Space)</TooltipContent></Tooltip>
        </div>

        {/* body */}
        <div className="flex min-h-0 flex-1">
          {/* left sidebar */}
          {sidebarOpen && (
            <div className="flex w-60 shrink-0 flex-col border-r border-[#303D59] bg-[#1E263B]">
              <div className="flex items-center gap-2 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[#98A9C4]"><Layers className="size-3.5" />Sessions</div>
              <div className="flex-1 space-y-1 overflow-y-auto px-2">
                <div className="rounded-lg border border-[#536684] bg-[#111522] px-3 py-2 text-sm">Current session<span className="block text-[11px] text-[#536684]">{messages.length} messages</span></div>
                <div className="rounded-lg px-3 py-2 text-sm text-[#536684]">No other sessions</div>
              </div>
              <div className="border-t border-[#303D59] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-[#98A9C4]"><span className="flex items-center gap-1.5"><Volume2 className="size-3.5" />Auto-speak</span><Switch checked={autoSpeak} onCheckedChange={setAutoSpeak} /></div>
                <div className="flex items-center justify-between text-xs text-[#98A9C4]"><span className="flex items-center gap-1.5"><Video className="size-3.5" />Remotion</span><Badge tone="muted">ready</Badge></div>
                {k3.installed && <div className="flex items-center justify-between text-xs text-[#98A9C4]"><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-emerald-400" />K3 Labs coding</span><Badge tone="good">default</Badge></div>}
                <div className="text-[10px] text-[#536684]">{isDesktop ? 'Desktop bridge connected' : 'Browser mode (no native bridge)'}</div>
              </div>
            </div>
          )}

          {/* center stream */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div ref={streamRef} className="flex-1 overflow-y-auto p-6">
              {messages.length === 0 && !streamText && (
                <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
                  <div className="relative">
                    <Orb state={agentState} size={200} colorFrom="#536684" colorTo="#DCE3EF" levelRef={levelRef} />
                  </div>
                  <div>
                    <h1 className="text-2xl font-semibold glow-text">Jarvis at your service</h1>
                    <p className="mt-2 max-w-md text-sm text-[#98A9C4]">Ask me to control your Windows desktop, capture the screen, run commands, or build a Remotion video. Hold <kbd className="rounded border border-[#303D59] bg-[#1E263B] px-1.5 py-0.5 text-[10px]">Alt+Shift+J</kbd> to talk.</p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {['What is on my screen?', 'Open Spotify and play focus', 'Make a 8s YouTube intro video', 'Show CPU and memory'].map((s) => (
                      <button key={s} onClick={() => void submit(s)} className="rounded-full border border-[#303D59] bg-[#1E263B] px-3 py-1.5 text-xs text-[#98A9C4] hover:border-[#536684] hover:text-[#DCE3EF]">{s}</button>
                    ))}
                  </div>
                  {k3.installed && (
                    <button onClick={() => void jarvis.k3Open()} className="flex items-center gap-2 rounded-full border border-[#536684]/50 bg-[#536684]/10 px-3 py-1.5 text-xs text-[#98A9C4] hover:border-[#536684] hover:text-[#DCE3EF]">
                      <span className="size-1.5 rounded-full bg-emerald-400" />K3 Labs is your default coding agent - say "fix this bug" and I route it there
                    </button>
                  )}
                </div>
              )}
              {messages.map((m) => (
                <div key={m.id} className={cn('mb-6 flex gap-3', m.role === 'user' && 'justify-end')}>
                  {m.role === 'assistant' && <div className="mt-1 size-7 shrink-0 rounded-full bg-gradient-to-br from-[#536684] to-[#98A9C4]" />}
                  <div className={cn('max-w-[75%] rounded-2xl px-4 py-3 text-sm', m.role === 'user' ? 'bg-[#536684]/20 border border-[#536684]' : 'bg-[#1E263B] border border-[#303D59]')}>
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {m.steps && m.steps.length > 0 && <ToolStepper steps={m.steps} />}
                  </div>
                </div>
              ))}
              {(streamText || steps.length > 0) && (
                <div className="mb-6 flex gap-3">
                  <div className="mt-1 size-7 shrink-0 rounded-full bg-gradient-to-br from-[#536684] to-[#98A9C4] animate-pulse" />
                  <div className="max-w-[75%] flex-1 rounded-2xl border border-[#303D59] bg-[#1E263B] px-4 py-3 text-sm">
                    {streamText && <p className="whitespace-pre-wrap">{streamText}{agentState === 'thinking' && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-[#DCE3EF] align-middle" />}</p>}
                    {steps.length > 0 && <ToolStepper steps={steps} />}
                  </div>
                </div>
              )}
            </div>
            <FrequencyWave levelRef={levelRef} ttsLevel={ttsLevel} state={agentState} orbId={orbId} input={input} setInput={setInput} onKeyDown={onKeyDown} onSubmit={() => void submit(input)} pushToTalk={pushToTalk} onTogglePushToTalk={togglePushToTalk} micError={micError} />
          </div>

          {/* right telemetry */}
          {telemetryOpen && (
            <TelemetryPanel telemetry={telemetry} focused={focused} approvals={approvals} onResolve={resolveApproval} screenControl={screenControl} onCycleScreenControl={cycleScreenControl} steps={steps} />
          )}
        </div>
    </div>
  );
}

// ===== floating pill mode =====
function PillView({ mode, setMode, orbId, setOrbId, agentState, levelRef, ttsLevel, streamText }: {
  mode: AppMode; setMode: (m: AppMode) => void; orbId: OrbId; setOrbId: (o: OrbId) => void;
  agentState: AgentState; levelRef: React.RefObject<number>; ttsLevel: number; streamText: string;
}) {
  const Orb = getOrb(orbId);
  const dragRef = useRef<HTMLDivElement>(null);
  useEffect(() => { document.body.classList.add('app-pill-mode'); return () => document.body.classList.remove('app-pill-mode'); }, []);
  const [cycle, setCycle] = useState(0);
  const orbIds: OrbId[] = ['nebula', 'particles', 'halo', 'mercury', 'grain', 'aura'];
  const level = agentState === 'speaking' ? ttsLevel : levelRef.current ?? 0;
  return (
    <div ref={dragRef} className="flex h-full items-center gap-3 rounded-[18px] border border-[#303D59] bg-[#1E263B]/95 px-3 shadow-2xl backdrop-blur-xl" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}>
      <div className="app-no-drag" onDoubleClick={() => setCycle((c) => c + 1)} onClick={() => { if (cycle > 0) { setOrbId(orbIds[(orbIds.indexOf(orbId) + 1) % orbIds.length]); setCycle(0); } }}>
        <Orb state={agentState} size={56} colorFrom="#536684" colorTo="#DCE3EF" levelRef={levelRef} />
      </div>
      <div className="min-w-0 flex-1 app-no-drag">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[#DCE3EF]">JARVIS</span>
          <span className="text-[10px] text-[#98A9C4]">{STATE_LABEL[agentState]}</span>
        </div>
        <div className="mt-1 truncate text-[11px] text-[#98A9C4]">{streamText || 'Running quietly in the background'}</div>
        <div className="mt-1"><FrequencyWave mini levelRef={levelRef} ttsLevel={ttsLevel} state={agentState} /></div>
      </div>
      <div className="flex items-center gap-1 app-no-drag">
        <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="size-7" onClick={async () => setMode(await jarvis.toggleMode())}><Maximize2 className="size-3.5" /></Button></TooltipTrigger><TooltipContent>Expand (Alt+Space)</TooltipContent></Tooltip>
      </div>
    </div>
  );
}
