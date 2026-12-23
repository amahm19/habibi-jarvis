# Jarvis: Windows Desktop AI Assistant

A full-featured desktop AI assistant for Windows built with **Electron + React + TypeScript + Tailwind CSS**, with a deep slate-navy dark theme and 6 curated VoiceOrbs.

![palette](https://img.shields.io/badge/theme-%23111522_%231E263B_%23303D59_%23536684_%2398A9C4_%23DCE3EF-blue)

## What it does

- **Full Command Center mode**: collapsible sessions sidebar, center agent stream with live tool-call stepper, collapsible telemetry panel, and a bottom voice/text dock with a live frequency waveform.
- **Floating Pill mode**: `Alt+Space` (or `Ctrl+Shift+J`) collapses Jarvis to a compact always-on-top draggable pill with the active orb, mini waveform, and current status. Switch back the same way; the session survives.
- **Windows control**: screen capture, UI Automation tree inspection (finds real buttons/inputs in any app), mouse move/click/drag/scroll, keyboard typing and hotkeys, app launching.
- **Safety**: 3-mode Screen Control switch (`Off` / `Ask Before Sensitive Actions` / `Full Auto`), a pending-approvals queue for destructive commands, and a **Double-Escape kill switch** that halts any automation loop instantly (also `Ctrl+Alt+K` globally).
- **Local voice pipeline**: faster-whisper `large-v3-turbo` STT, edge-tts (online) or kokoro-onnx (offline) TTS with word-level caption timestamps, push-to-talk on `Alt+Shift+J`.
- **Agentic tools**: the model can call shell, screen capture, UI inspection, mouse/keyboard, Remotion video generation, and TTS tools in a loop until the task is done.
- **Remotion video runner**: generates 1920x1080 YouTube or 1080x1920 Shorts MP4s from a voice prompt.

## The 6 orbs

NebulaOrb (WebGL 3D sphere), ParticlesOrb (Canvas particle sphere), HaloOrb (CSS conic halo), MercuryOrb (Shader liquid metal), GrainOrb (Shader grainy blob), AuraField (Shader energy ring). Vendored from [amunozdev/voiceorbs](https://github.com/amunozdev/voiceorbs) with the shared 7-state `OrbProps` contract and live `levelRef` mic reactivity. Switch from the top HUD bar; all default to `colorFrom="#536684"` / `colorTo="#DCE3EF"`.

## Setup

```powershell
npm install
```

### Model endpoint (required for the agent)

Point Jarvis at any OpenAI-compatible chat completions endpoint:

- **LM Studio** (recommended): start the local server on `http://localhost:1234/v1`, load any tool-calling model (e.g. `qwen2.5-7b-instruct`), and set the model name in the config.
- **Ollama**: `ollama serve` on `http://localhost:11434/v1` with a tool-capable model.
- Any remote OpenAI-compatible API.

Configure via `jarvis-config.json` in `%APPDATA%/jarvis/` (or the settings UI):

```json
{
  "agent": { "baseUrl": "http://localhost:1234/v1", "apiKey": "", "model": "qwen2.5-7b-instruct", "temperature": 0.4 },
  "voice": { "sttModel": "large-v3-turbo", "ttsProvider": "edge", "ttsVoice": "en-US-GuyNeural", "rate": 1, "autoSpeak": true }
}
```

### Voice dependencies (optional, for the local pipeline)

```powershell
pip install edge-tts          # online neural TTS
pip install faster-whisper    # local STT (large-v3-turbo downloads ~3GB on first use)
pip install kokoro-onnx soundfile   # offline TTS alternative
```

## Run

```powershell
npm run dev     # vite dev server + electron with hot reload
npm start       # run the built app (npm run build first)
npm run build   # typecheck + build renderer + bundle main
```

## Global hotkeys

| Hotkey | Action |
|---|---|
| `Alt+Space` | Toggle Full Command Center / Floating Pill |
| `Ctrl+Shift+J` | Same toggle (alternate) |
| `Alt+Shift+J` | Push-to-talk |
| `Esc` `Esc` (double) | Emergency kill switch for automation |
| `Ctrl+Alt+K` | Same kill switch, global |

## Project layout

```
src/
  main/          Electron main process: windows, tray, hotkeys, IPC, agent loop,
                 approvals/kill switch, Windows bridge (PowerShell), voice, Remotion
  preload/       contextBridge surface (typed JarvisBridge)
  orbs/          the 6 vendored VoiceOrbs + shared hooks (useAudioLevel, ...)
  components/
    hud/         AuroraStrip, TelemetryPanel, ToolStepper, FrequencyWave
    orbs/        OrbPill (compact mode)
    ui/          shadcn-style primitives (Button, Card, Input, Badge, Switch, Tooltip)
  lib/           bridge types + cn/utils
```

## Notes

- The Windows bridge shells out to PowerShell for telemetry (Win32_Processor/Operating_System), UI Automation (UIAutomationClient), input synthesis (user32 SendInput), and screenshots (System.Drawing CopyFromScreen).
- Screenshot capture returns PNG data URLs the model can inspect via vision.
- Remotion renders happen in `~/JarvisVideos/<name>/` with their own npm install; the first run takes a few minutes.
- No data leaves the machine except prompts to the model endpoint you configure (and edge-tts audio if you pick that TTS provider).
