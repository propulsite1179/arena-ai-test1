# NULL — THE LAST WEBSITE

The internet is gone. What you found is the last active fragment of the network:
an entity called **NULL**. It rebuilds itself from your movements — and it remembers.

An experimental, cinematic, real-time 3D web experience. Nine zones, one continuous
camera dolly, a hundred thousand GPU particles, real physics, procedural spatial
audio and a generative artifact that is yours alone.

---

## Run it

```bash
npm install
npm run dev        # development — http://localhost:5173
npm run build      # production build → dist/
npm run preview    # serve the production build
npm run typecheck  # strict TypeScript check
```

No API keys, no backend, no tracking. Everything is generated in the browser.

## The journey

| # | Zone | What happens |
|---|------|--------------|
| 00 | VOID | A single pulsing pixel. SIGNAL DETECTED. Real preloading behind the progress bar. |
| 01 | AWAKENING | NULL — a displaced liquid-metal shell around an emissive core, wrapped in a particle halo. The pointer repels particles when fast, attracts while held, pulses on release. |
| 02 | DESCENT | Scroll is a timeline, not a page. The camera pushes through NULL: dissolve to wireframe, blackout membrane, then the world inside. |
| 03 | INNER WORLD | 200+ instanced monoliths, hundreds of meters tall, silhouetted in fog with razor-thin emissive seams. |
| 04 | MEMORY ARCHIVE | Floating image plates (original generated photography) that sleep until you approach; hover bends them. One image is a **portal**: it splits into luminance-depth slices as you approach, and the camera passes straight through it. |
| 05 | GRAVITY FAILURE | Rapier physics. The word MEMORY built from rigid letter blocks. Gravity decays 1.00 → −0.18 (everything floats), then SYSTEM FAILURE slams it back. Grab and throw the blocks. |
| 06 | SIGNAL | A broadcasting monolith inside a particle torus. Bass swells its aura, mids ripple its faces, transients fire a light column — all from real Web Audio analysis. |
| 07 | COLLAPSE | Scan-bands eat the architecture, plates shred, captions degrade character by character (R_C_NSTR_CTI_N), the HUD itself is aspirated into the scene. |
| 08 | SINGULARITY | Everything converges. Audio riser, hard cut, pure white. *NULL HAS REMEMBERED YOU.* |
| 09 | ARTIFACT | A generative poster computed from your real session metrics (duration, entropy, curiosity, velocity, seed). Exportable as PNG. |

## Architecture

```
src/
  App.tsx                 orchestration only — React never drives frames
  main.tsx
  styles/global.css       design system (Void Black / Bone / Signal Orange)
  stores/experience.ts    Zustand — phase, quality, sound, zone (low-frequency state)
  systems/
    runtime.ts            mutable per-frame state shared by all loops
    capabilities.ts       WebGPU/WebGL2/DPR/touch/reduced-motion detection → tier
    timeline.ts           virtual scroll → damped 0..1 progress, zones, captions
    interaction.ts        pointer physics: velocity, hold, impulse + metrics
    session.ts            seed, visit counter, anomaly memory (localStorage)
    assets.ts             centralised loading with REAL progress
  three/
    Experience.ts         renderer, loop, adaptive governor, event wiring
    CameraRig.ts          Catmull-Rom dolly + focus overrides + damped parallax
    Particles.ts          one draw call, 12k–140k points, 5-state GPU morphing
    NullEntity.ts         fbm-displaced shell / core / filament cage
    InnerWorld.ts         instanced monoliths with collapse shader
    MemoryArchive.ts      liquid-image plates + the portal slices
    GravityChamber.ts     Rapier world, letter blocks, drag & fling
    SignalMonolith.ts     audio-reactive material + transient beam
  audio/AudioEngine.ts    procedural drone/sub/noise + 3 HRTF spatial hums,
                          analyser → bass/mid/treble/rms/transient
  ui/                     Boot, Hud, Captions, Cursor, SystemMenu, Artifact,
                          Grain, Membrane
```

### Principles

- **No per-frame React.** The render loop reads `runtime` and `interaction`
  directly; HUD numbers are direct DOM writes on a 120 ms ticker.
- **Nothing is faked.** The loader tracks actual asset promises. The audio
  visuals read a real `AnalyserNode`. Gravity is a real physics engine.
  The artifact numbers are your actual session.
- **One draw call per system.** Particles are a single `THREE.Points`;
  the world is a single `InstancedMesh`.

## Quality & fallbacks

Startup probes WebGL2/WebGPU, DPR, cores, and touch → assigns a tier
(ULTRA / HIGH / BALANCED / MOBILE / SAFE) controlling particle count, DPR cap,
fog and AA. A runtime governor watches FPS in 2 s windows and gently scales
render resolution. Override via **ESC → SYSTEM → QUALITY**.

- **No WebGPU required** — the experience is WebGL2-first by design.
- **No WebGL2 at all** → a static DOM fallback still delivers the seed and story.
- **prefers-reduced-motion** honored (and toggleable): heavier damping,
  no parallax, no grain shift, instant timeline settle.
- **Audio is opt-in** (INITIALIZE WITH SOUND) and always mutable; the
  microphone mode (ESC → EXPERIMENTAL) is analysed locally, never recorded
  or transmitted.
- If an image asset ever fails, a procedural plate is generated instead —
  no 404 holes.

## Interactions & secrets

- Scroll / swipe / arrow keys — move through time
- Move fast near NULL — particles scatter; press & hold — they gather; release — pulse
- Grab the MEMORY letters in zone 005 and throw them
- `ESC` — system menu (sound, motion, quality, restart, about)
- Type `NULL` anywhere… the anomaly answers in Signal Orange
- Hold `SHIFT` — time dilates
- Come back later. It remembers. (`YOU CAME BACK.`)

## Assets

All imagery in `public/media/` is original, generated for this project in a
single visual language (brutalist monochrome, bone light on void black).
All audio is synthesized at runtime with the Web Audio API. Fonts:
Archivo Variable + IBM Plex Mono via Fontsource (OFL).

## Stack

React 19 · TypeScript strict · Vite · Three.js · Rapier (`@dimforge/rapier3d-compat`,
lazy-loaded) · Zustand · Web Audio API. No animation library — every motion
curve is hand-rolled exponential damping, which is what gives the camera its
weight.
