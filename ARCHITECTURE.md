# AshenEcho architecture

## Authority and isolation
The user-selected locations override old paths in SPEC.md: main is `/workspace/ashenecho/app`; peers use `/workspace/ashenecho/wt/p1`, `p2`, `p3` and `feat/p1`, `feat/p2`, `feat/p3`. Only this repository may be accessed. Preserve SPEC.md and LICENSE byte-for-byte. Bun only. Playwright can use `CHROMIUM_PATH` or the managed headless Chromium at `/workspace/ashenecho/tmp/chromium`. System Chromium cannot launch in this environment; normal Playwright downloads are blocked.

## Ownership and exported entry points
- p1: `src/game/index.ts` exports `createGame(): Game`; `src/render/index.ts` exports `createRenderer(canvas:HTMLCanvasElement): Renderer`. Own all game/render files.
- p2: `src/ai/index.ts` exports `createHybridAI(onTactic:(t:Tactic)=>void): HybridAI`; own AI/Firebase/iOS. Firebase 12.19.0 installed. Verify SDK types directly. Main awaits initialize, prepare only from explicit user gesture. AI tick runs at 4 Hz, async tasks never awaited by rendering.
- p3: `src/audio/index.ts` exports `createAudio(): GameAudio`; `src/ui/index.ts` exports `createUI(root:HTMLElement,actions:UIActions): GameUI`; CSS in `src/ui/style.css`. Own tests including `tests/verify.mjs` and Bun unit tests.
- Lead: shared `src/types.ts`, main, scripts, public shell/PWA, docs, integration and publication.

`src/types.ts` is the shared contract. Import its types. Ask Lead before changing contract; extend local/private state freely. Constructor/initialization allocations are allowed; no arrays, objects, matrices or closures allocated in the hot render/simulation loops. UI refresh 10 Hz, AI tick 4 Hz. Simulation fixed at 1/60 s, max 4 catch-up ticks; rendering requestAnimationFrame.

## Combat, input, and rendering
Game holds mutable state and a trace. Input axes are [-1,1], x=right, z=backward; action flags are edge triggers. Game consumes action flags, resetting each to false after processing; block is held. UI maps WASD/arrows, J/left click attack, K/right click parry, Space dodge, E deathblow, Enter start, R retry. Game event handler uses primitive parameters and must not allocate event records. Retry resets the same records in under 0.5s. At run end a deterministic next-run doctrine is applied synchronously; a cloud replacement is accepted only while that same run remains ended in the same active page lifetime. No result is carried forward into a later generation. Renderer may inspect action/actionTime/windup and owns particle simulation; integrate event feedback via state flash/shake if needed. Keep silhouettes readable against the temple.

## AI and trust boundaries
Device inference only occurs on real supported device capabilities. Do not mislabel local rules as a model or invent Nano version names. Rules fallback explicitly displays `heuristic`. Model latency is measured (not guaranteed). Missing Firebase credentials means local mode; no hidden network calls. Cloud work ONLY between runs with explicit cloud configuration. Airplane toggle cancels/suppresses calls. Structured doctrine is validated and clamped; bad output uses deterministic local doctrine. No secrets/service-account keys in client config. Model text is data, never executable code. The game stays playable with no network/model.

## Runtime + verification
Lead composes modules in main; window.__ASHENECHO__ exposes read-only primitive combat cues, snapshot/perf evidence and safe input hooks for tests (no damage cheats). CPU and frame intervals measured separately; exact p95 uses caller-owned scratch with selection instead of full sorting; SwiftShader is explicitly software rendering, not hardware 60 FPS proof. `bunx tsc --noEmit`, `bun test`, `bun run build`, `bun run verify` are release gates. Ten desktop and phone captures under ignored `media/`, plus a source-pinned JSON report. Atomic progress checkpoints are explicitly ineligible for release. `bun tests/lifecycle.mjs` records actual history-cache eligibility separately from synthetic park/restore assertions. Release packaging rejects uncommitted builds and mismatched browser evidence. Drive title/start/parry/death/retry/victory with real input. Poll frozen primitive cue getters to avoid allocating a full snapshot each test frame; snapshots remain isolated copies. Explicitly report unsupported native/device/cloud checks.

## Visual direction
Wet basalt, parchment mist, vermilion cloth/torii, warm lanterns, broad dark roof silhouettes, calligraphy-like typography. A real 3D arena, no SaaS cards/gradients. Title should be a composed scene with asymmetrical editorial title, clear single primary action. Hero and boss distinct articulated silhouettes; weapons in hand. Camera holds both in combat. HUD sparse, legible on desktop and phone; telemetry opt-in.

## Page lifetime
Persisted pagehide parks the duel without destroying its UI or GPU state. Hidden, paused or parked pages suspend AI and mute audio. Restoration resets wall-clock accumulation and starts at most one frame chain, preserves manual pause, and attempts audio recovery only for a previously unlocked graph. Pending director results are invalidated across a suspension even when the same ended run returns. A nonpersisted pagehide fully disposes the runtime. Graphics context restoration still requires a reload, deferred until the parked page is visible again.
