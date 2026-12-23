import { useEffect, useState } from 'react';
import { Cpu, MemoryStick, Monitor, ShieldCheck, ShieldAlert, Check, X, Terminal, AppWindow, Radio } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ApprovalRequest, TelemetrySample, ToolStep } from '@/lib/bridge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function TelemetryPanel({ telemetry, focused, approvals, onResolve, screenControl, onCycleScreenControl, steps }: {
  telemetry: TelemetrySample | null;
  focused: { title: string; app: string };
  approvals: ApprovalRequest[];
  onResolve: (id: string, allow: boolean) => void;
  screenControl: 'off' | 'ask' | 'auto';
  onCycleScreenControl: () => void;
  steps: ToolStep[];
}) {
  const [uptime, setUptime] = useState('');
  useEffect(() => {
    if (!telemetry) return;
    const h = Math.floor(telemetry.uptime / 3600), m = Math.floor((telemetry.uptime % 3600) / 60);
    setUptime(`${h}h ${m}m`);
  }, [telemetry]);

  const sc = { off: { icon: ShieldCheck, label: 'Off', tone: 'muted' as const }, ask: { icon: ShieldAlert, label: 'Ask first', tone: 'warn' as const }, auto: { icon: ShieldCheck, label: 'Full auto', tone: 'good' as const } }[screenControl];

  return (
    <div className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto border-l border-[#303D59] bg-[#1E263B] p-3">
      {/* system */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#98A9C4]"><Cpu className="size-3.5" />System</CardTitle></CardHeader>
        <CardContent className="space-y-2.5">
          <Meter label="CPU" value={telemetry?.cpu ?? 0} unit="%" sub={telemetry?.cpuModel?.split('@')[0]?.trim()} />
          <Meter label="RAM" value={telemetry?.ram ?? 0} unit="%" sub={telemetry ? `${(telemetry.ramUsed / 1e9).toFixed(1)} / ${(telemetry.ramTotal / 1e9).toFixed(1)} GB` : ''} />
          <div className="flex justify-between text-[10px] text-[#536684]"><span>{telemetry?.hostname}</span><span>up {uptime}</span></div>
        </CardContent>
      </Card>

      {/* focus */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#98A9C4]"><Monitor className="size-3.5" />Focused window</CardTitle></CardHeader>
        <CardContent>
          <div className="truncate text-sm text-[#DCE3EF]" title={focused.title}>{focused.title || '—'}</div>
          <div className="text-[10px] uppercase tracking-wider text-[#536684]">{focused.app}</div>
        </CardContent>
      </Card>

      {/* screen control */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#98A9C4]"><sc.icon className="size-3.5" />Screen control</CardTitle></CardHeader>
        <CardContent>
          <button onClick={onCycleScreenControl} className="flex w-full items-center justify-between rounded-lg border border-[#303D59] bg-[#111522] px-3 py-2 text-left hover:border-[#536684]">
            <span className="flex items-center gap-2 text-sm"><sc.icon className={cn('size-4', screenControl === 'auto' ? 'text-[#8fd6b4]' : screenControl === 'ask' ? 'text-[#e8c96a]' : 'text-[#98A9C4]')} /><Badge tone={sc.tone}>{sc.label}</Badge></span>
            <span className="text-[10px] text-[#536684]">click to cycle</span>
          </button>
          <p className="mt-2 text-[10px] text-[#536684]">Double-Esc at any time stops an automation loop instantly.</p>
        </CardContent>
      </Card>

      {/* approvals */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#98A9C4]"><ShieldAlert className="size-3.5" />Pending approvals {approvals.length > 0 && <Badge tone="warn">{approvals.length}</Badge>}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {approvals.length === 0 && <p className="text-[11px] text-[#536684]">Nothing waiting. Jarvis will ask before sensitive actions.</p>}
          {approvals.map((a) => (
            <div key={a.id} className="rounded-lg border border-[#8a6d1f] bg-[#2a2410] p-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#e8c96a]"><Terminal className="size-3" />{a.title}</div>
              <p className="mt-1 break-all font-mono text-[10px] text-[#98A9C4]">{a.detail}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="glow" className="h-7 flex-1" onClick={() => onResolve(a.id, true)}><Check className="size-3" />Allow</Button>
                <Button size="sm" variant="danger" className="h-7 flex-1" onClick={() => onResolve(a.id, false)}><X className="size-3" />Deny</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* live steps */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#98A9C4]"><Radio className="size-3.5" />Live activity</CardTitle></CardHeader>
        <CardContent>
          {steps.length === 0 ? <p className="text-[11px] text-[#536684]">Agent idle.</p> : (
            <div className="space-y-1.5">
              {steps.slice(-6).map((s) => (
                <div key={s.id} className="flex items-center gap-2 text-[11px]">
                  {s.status === 'running' ? <span className="size-2 animate-pulse rounded-full bg-[#DCE3EF]" /> : <span className={cn('size-2 rounded-full', s.status === 'ok' ? 'bg-[#2d6a4f]' : 'bg-[#8b3a3a]')} />}
                  <span className="truncate font-mono text-[#98A9C4]">{s.label}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Meter({ label, value, unit, sub }: { label: string; value: number; unit: string; sub?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] text-[#98A9C4]">{label}</span>
        <span className="font-mono text-sm text-[#DCE3EF]">{value.toFixed(0)}<span className="text-[10px] text-[#536684]">{unit}</span></span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#111522]">
        <div className="h-full rounded-full bg-gradient-to-r from-[#536684] to-[#DCE3EF] transition-all duration-700" style={{ width: `${Math.min(100, value)}%` }} />
      </div>
      {sub && <div className="mt-0.5 truncate text-[10px] text-[#536684]">{sub}</div>}
    </div>
  );
}
