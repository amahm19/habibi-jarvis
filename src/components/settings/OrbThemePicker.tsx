// Orb Color Customizer: 5 presets + two live color pickers. Persists via config IPC,
// and applies to every orb instance through props (colorFrom / colorTo).
import { Check, Palette, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { OrbThemeConfig } from '@/lib/bridge';

export interface OrbPreset { id: string; name: string; colorFrom: string; colorTo: string }

export const ORB_PRESETS: OrbPreset[] = [
  { id: 'slate-navy', name: 'Slate Navy Default', colorFrom: '#536684', colorTo: '#DCE3EF' },
  { id: 'arc-cyan', name: 'Arc Cyan', colorFrom: '#0284C7', colorTo: '#38BDF8' },
  { id: 'emerald-matrix', name: 'Emerald Matrix', colorFrom: '#059669', colorTo: '#6EE7B7' },
  { id: 'solar-amber', name: 'Solar Amber', colorFrom: '#D97706', colorTo: '#FDE68A' },
  { id: 'violet-pulse', name: 'Violet Pulse', colorFrom: '#7C3AED', colorTo: '#C4B5FD' },
];

const normalizeHex = (v: string): string => {
  const clean = v.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) return `#${clean.slice(1).split('').map((c) => c + c).join('')}`.toUpperCase();
  return clean.startsWith('#') ? clean : `#${clean}`;
};

export const isHex = (v: string): boolean => /^#[0-9a-fA-F]{6}$/.test(v);

export function OrbThemePicker({ theme, onChange, compact = false }: {
  theme: OrbThemeConfig;
  onChange: (t: OrbThemeConfig) => void;
  compact?: boolean;
}) {
  const activePreset = ORB_PRESETS.find((p) => p.colorFrom.toLowerCase() === theme.colorFrom.toLowerCase() && p.colorTo.toLowerCase() === theme.colorTo.toLowerCase());

  const picker = (key: 'colorFrom' | 'colorTo', label: string) => (
    <label className="flex flex-1 items-center gap-2 rounded-lg border border-[#303D59] bg-[#111522] px-2 py-1.5">
      <input
        type="color"
        aria-label={`${label} color`}
        value={isHex(theme[key]) ? theme[key].toLowerCase() : '#536684'}
        onChange={(e) => onChange({ ...theme, [key]: e.target.value.toUpperCase() })}
        className="size-6 shrink-0 cursor-pointer rounded border border-[#303D59] bg-transparent p-0"
      />
      <span className="flex min-w-0 flex-col">
        <span className="text-[10px] uppercase tracking-wider text-[#536684]">{label}</span>
        <input
          value={theme[key]}
          spellCheck={false}
          onChange={(e) => { const v = e.target.value; onChange({ ...theme, [key]: v }); }}
          onBlur={(e) => { const v = normalizeHex(e.target.value); if (isHex(v)) onChange({ ...theme, [key]: v }); }}
          className="w-full bg-transparent font-mono text-xs text-[#DCE3EF] outline-none"
        />
      </span>
    </label>
  );

  return (
    <div className={cn('space-y-2.5', !compact && 'rounded-xl border border-[#303D59] bg-[#1E263B] p-3')}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#98A9C4]"><Palette className="size-3.5" />Orb colors</span>
        <button
          onClick={() => onChange({ colorFrom: ORB_PRESETS[0].colorFrom, colorTo: ORB_PRESETS[0].colorTo })}
          className="flex items-center gap-1 text-[10px] text-[#536684] hover:text-[#DCE3EF]"
          title="Reset to Slate Navy Default"
        ><RotateCcw className="size-3" />Reset</button>
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        {ORB_PRESETS.map((p) => {
          const active = activePreset?.id === p.id || (p.colorFrom.toLowerCase() === theme.colorFrom.toLowerCase() && p.colorTo.toLowerCase() === theme.colorTo.toLowerCase());
          return (
            <button
              key={p.id}
              onClick={() => onChange({ colorFrom: p.colorFrom, colorTo: p.colorTo })}
              className={cn(
                'flex items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors',
                active ? 'border-[#536684] bg-[#111522] text-[#DCE3EF]' : 'border-[#303D59] bg-[#111522]/60 text-[#98A9C4] hover:border-[#536684] hover:text-[#DCE3EF]',
              )}
            >
              <span className="size-5 shrink-0 rounded-full border border-[#303D59]" style={{ background: `linear-gradient(135deg, ${p.colorFrom}, ${p.colorTo})` }} />
              <span className="flex-1">{p.name}</span>
              <span className="hidden font-mono text-[9px] text-[#536684] sm:inline">{p.colorFrom} → {p.colorTo}</span>
              {active && <Check className="size-3.5 text-[#DCE3EF]" />}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        {picker('colorFrom', 'Color from')}
        {picker('colorTo', 'Color to')}
      </div>
      <div className="flex items-center gap-2 rounded-lg border border-[#303D59] bg-[#111522] px-2 py-1.5">
        <span className="size-4 rounded-full" style={{ background: `linear-gradient(135deg, ${theme.colorFrom}, ${theme.colorTo})` }} />
        <span className="text-[11px] text-[#98A9C4]">Applied live to all 6 orbs and the floating pill.</span>
      </div>
    </div>
  );
}
