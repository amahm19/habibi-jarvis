import { useState } from 'react';
import { ChevronDown, ChevronRight, Check, X, Loader2, Circle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ToolStep } from '@/lib/bridge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

const ICONS: Record<ToolStep['status'], React.ReactNode> = {
  pending: <Circle className="size-3.5 text-[#536684]" />,
  running: <Loader2 className="size-3.5 animate-spin text-[#DCE3EF]" />,
  ok: <Check className="size-3.5 text-[#8fd6b4]" />,
  error: <X className="size-3.5 text-[#e8a0a0]" />,
};

export function ToolStepper({ steps, defaultOpen = true }: { steps: ToolStep[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  if (steps.length === 0) return null;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mt-3">
      <CollapsibleTrigger className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#98A9C4] hover:text-[#DCE3EF]">
        {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        Execution steps <span className="text-[#536684]">({steps.filter((s) => s.status === 'ok').length}/{steps.length})</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="mt-2 space-y-0 border-l border-[#303D59] pl-4 ml-1">
          {steps.map((s, i) => (
            <li key={s.id} className="relative pb-3 last:pb-0">
              <span className="absolute -left-[21px] top-0.5 grid size-4 place-items-center rounded-full border border-[#303D59] bg-[#1E263B]">{ICONS[s.status]}</span>
              <StepRow index={i + 1} step={s} />
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}

function StepRow({ index, step }: { index: number; step: ToolStep }) {
  const [showLogs, setShowLogs] = useState(false);
  const hasLogs = step.logs && step.logs.length > 0;
  return (
    <div>
      <button
        className="flex w-full items-center gap-2 text-left"
        onClick={() => hasLogs && setShowLogs((v) => !v)}
      >
        <span className="font-mono text-[11px] text-[#536684]">{index}.</span>
        <span className={cn('font-mono text-xs', step.status === 'error' ? 'text-[#e8a0a0]' : 'text-[#DCE3EF]')}>{step.label}</span>
        {hasLogs && <span className="text-[10px] text-[#536684]">{showLogs ? 'hide' : 'logs'}</span>}
      </button>
      {step.detail && <p className="mt-0.5 break-all pl-6 font-mono text-[10px] text-[#536684]">{step.detail}</p>}
      {showLogs && hasLogs && (
        <pre className="mt-1 max-h-40 overflow-auto rounded-md border border-[#303D59] bg-[#111522] p-2 font-mono text-[10px] leading-relaxed text-[#98A9C4]">{step.logs!.join('\n')}</pre>
      )}
    </div>
  );
}
