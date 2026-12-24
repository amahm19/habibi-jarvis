// Top-HUD provider health indicator: green/red dot with the live status message and
// one-click remediation (start Ollama, switch to K3 CLI, open settings).
import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Play, Server, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { jarvis, type ProviderHealth } from '@/lib/bridge';

export function ProviderPill({ health, onOpenSettings, onHealth }: {
  health: ProviderHealth | null;
  onOpenSettings: () => void;
  onHealth: (h: ProviderHealth) => void;
}) {
  const [busy, setBusy] = useState<'none' | 'check' | 'start'>('none');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const ok = health?.ok ?? false;
  const checked = Boolean(health);
  const providerName = health?.provider === 'k3' ? 'K3 CLI' : health?.provider === 'custom' ? 'Custom API' : 'Ollama';

  const fix = async () => {
    if (health?.action === 'start-ollama') {
      setBusy('start');
      try { onHealth(await jarvis.providerStartOllama()); } finally { setBusy('none'); }
    } else {
      onOpenSettings();
      setOpen(false);
    }
  };

  return (
    <div ref={ref} className="relative app-no-drag">
      <button
          onClick={() => setOpen((v) => !v)}
          className={cn('flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-colors',
            ok ? 'border-[#2d6a4f]/60 bg-[#12241c]/60 text-[#8fd6b4]' : checked ? 'border-[#8b3a3a]/60 bg-[#2a1515]/60 text-[#e8a0a0]' : 'border-[#303D59] bg-[#111522] text-[#98A9C4]')}
          title={health?.message ?? 'Checking model connection…'}
        >
          <span className={cn('size-1.5 rounded-full', ok ? 'bg-[#4ade80]' : checked ? 'animate-pulse bg-[#f87171]' : 'bg-[#98A9C4]')} />
          <span className="max-w-[220px] truncate">{health?.message ?? 'Checking model connection…'}</span>
        </button>
      {open && (
        <div className="absolute right-0 top-8 z-50 w-80 rounded-xl border border-[#303D59] bg-[#1E263B] p-3 shadow-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#DCE3EF]"><Server className="size-3.5 text-[#536684]" />Model provider · {providerName}</div>
          <p className={cn('mt-1.5 flex items-start gap-1.5 text-[11px]', ok ? 'text-[#8fd6b4]' : 'text-[#e8a0a0]')}>
            {!ok && <TriangleAlert className="mt-0.5 size-3 shrink-0" />}{health?.message ?? 'Not checked yet'}
          </p>
          {health?.models && health.models.length > 0 && (
            <p className="mt-1 text-[10px] text-[#98A9C4]">Models: {health.models.slice(0, 6).join(', ')}{health.models.length > 6 ? ` +${health.models.length - 6}` : ''}</p>
          )}
          <div className="mt-2.5 flex gap-1.5">
            <button
              onClick={async () => { setBusy('check'); try { onHealth(await jarvis.providerHealth()); } finally { setBusy('none'); } }}
              className="flex items-center gap-1 rounded-lg border border-[#303D59] bg-[#111522] px-2 py-1 text-[11px] text-[#98A9C4] hover:border-[#536684] hover:text-[#DCE3EF]"
            >
              {busy === 'check' ? <RefreshCw className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}Recheck
            </button>
            {!ok && health?.action === 'start-ollama' && (
              <button onClick={fix} className="flex items-center gap-1 rounded-lg border border-[#536684] bg-[#536684]/20 px-2 py-1 text-[11px] text-[#DCE3EF] hover:bg-[#536684]/30">
                {busy === 'start' ? <RefreshCw className="size-3 animate-spin" /> : <Play className="size-3" />}Start Ollama
              </button>
            )}
            {!ok && (
              <button onClick={fix} className="flex items-center gap-1 rounded-lg border border-[#303D59] bg-[#111522] px-2 py-1 text-[11px] text-[#98A9C4] hover:border-[#536684] hover:text-[#DCE3EF]">
                <Server className="size-3" />{health?.action === 'start-ollama' ? 'Switch to K3 CLI' : 'Open provider settings'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

