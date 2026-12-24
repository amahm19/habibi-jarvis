import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, TriangleAlert, Settings2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getOrb } from '@/orbs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { audioErrorMessage } from '@/orbs/lib/use-audio-level';

const BARS = 28;

export function FrequencyWave({ levelRef, ttsLevel, state, orbId, colorFrom = '#536684', colorTo = '#DCE3EF', input, setInput, onKeyDown, onSubmit, pushToTalk, onTogglePushToTalk, micError, onOpenSettings, mini }: {
  levelRef: React.RefObject<number>;
  ttsLevel: number;
  state: string;
  orbId?: string;
  colorFrom?: string;
  colorTo?: string;
  input?: string;
  setInput?: (v: string) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onSubmit?: () => void;
  pushToTalk?: boolean;
  onTogglePushToTalk?: () => void;
  micError?: string | null;
  onOpenSettings?: () => void;
  mini?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bars, setBars] = useState<number[]>(() => new Array(BARS).fill(0));

  useEffect(() => {
    let raf = 0;
    const smooth = new Array(BARS).fill(0);
    const tick = () => {
      const base = state === 'speaking' ? ttsLevel : levelRef.current ?? 0;
      const active = base > 0.01;
      for (let i = 0; i < BARS; i++) {
        const envelope = Math.sin((i / (BARS - 1)) * Math.PI);
        const jitter = active ? (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7 + performance.now() / 90))) : 0.06 + 0.04 * Math.sin(i * 2.1 + performance.now() / 700);
        const target = Math.max(0.04, base * envelope * jitter * (state === 'speaking' ? 1 : 1.15));
        smooth[i] += (target - smooth[i]) * 0.35;
      }
      setBars([...smooth]);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state, ttsLevel, levelRef]);

  if (mini) {
    return (
      <div className="flex h-4 items-end gap-[2px]">
        {bars.slice(0, 16).map((v, i) => (
          <span key={i} className="w-[3px] rounded-sm transition-[height] duration-75" style={{ height: `${Math.max(2, v * 16)}px`, opacity: 0.35 + v * 0.65, background: `linear-gradient(to top, ${colorFrom}, ${colorTo})` }} />
        ))}
      </div>
    );
  }

  const Orb = orbId ? getOrb(orbId) : null;

  return (
    <div className="border-t border-[#303D59] bg-[#1E263B] p-3">
      <div className="flex items-end gap-3">
        {Orb && (
          <div className="shrink-0 pb-0.5">
            <Orb state={state as 'idle'} size={44} colorFrom={colorFrom} colorTo={colorTo} levelRef={levelRef} />
          </div>
        )}
        <div className="flex h-10 min-w-0 flex-1 items-end gap-[3px] overflow-hidden rounded-lg border border-[#303D59] bg-[#111522] px-2 pb-1.5 pt-1">
          {bars.map((v, i) => (
            <span key={i} className="flex-1 rounded-sm transition-[height] duration-75" style={{ height: `${Math.max(3, v * 28)}px`, opacity: 0.35 + v * 0.65, background: `linear-gradient(to top, ${colorFrom}, ${colorTo})` }} />
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant={pushToTalk ? 'glow' : 'elev'} size="icon" className="size-9 shrink-0" onClick={onTogglePushToTalk}>
              {pushToTalk ? <Mic className="size-4" /> : <MicOff className="size-4" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{micError ? `Mic: ${audioErrorMessage(micError)}` : pushToTalk ? 'Stop listening (Alt+Shift+J)' : 'Push to talk (Alt+Shift+J)'}</TooltipContent>
        </Tooltip>
        <Input
          value={input}
          onChange={(e) => setInput?.(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={pushToTalk ? 'Listening… or type here' : 'Ask Jarvis to control your desktop…'}
          className="h-9 flex-1 border-[#303D59] bg-[#111522]"
        />
        <Button variant="glow" size="icon" className="size-9 shrink-0" onClick={onSubmit} disabled={!input?.trim()}>
          <Send className="size-4" />
        </Button>
      </div>
      {micError && (
        <p className="mt-1.5 flex items-center gap-1 text-[10px] text-[#e8a0a0]">
          <TriangleAlert className="size-3" />{audioErrorMessage(micError)}.
          {micError === 'permission-denied' && onOpenSettings && (
            <button onClick={onOpenSettings} className="ml-1 inline-flex items-center gap-0.5 underline hover:text-[#DCE3EF]"><Settings2 className="size-3" />Open mic settings</button>
          )}
          <span className="text-[#98A9C4]">Text input still works.</span>
        </p>
      )}
    </div>
  );
}
