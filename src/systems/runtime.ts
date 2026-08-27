/**
 * Mutable per-frame runtime state shared between the render loop, DOM layers
 * and audio engine. Never mirrored into React state — read directly inside
 * rAF loops.
 */
export interface AudioBands {
  bass: number;
  mid: number;
  treble: number;
  rms: number;
  transient: number;
}

export interface Runtime {
  /** damped global timeline progress 0..1 */
  progress: number;
  /** raw (target) progress 0..1 */
  targetProgress: number;
  /** current zone index */
  zone: number;
  /** elapsed seconds since INITIALIZE */
  elapsed: number;
  /** actual rapier gravity y in the gravity chamber */
  gravityY: number;
  /** whether physics is live */
  physicsLive: boolean;
  /** analysed audio bands (all 0 when muted) */
  bands: AudioBands;
  /** true while the anomaly (easter egg) tint is active */
  anomaly: number;
  /** global time scale (SHIFT easter egg slows the world) */
  timeScale: number;
  /** current fps estimate */
  fps: number;
  /** live particle draw count */
  particleCount: number;
  /** camera world z, for HUD depth readout */
  depth: number;
}

export const runtime: Runtime = {
  progress: 0,
  targetProgress: 0,
  zone: 0,
  elapsed: 0,
  gravityY: 0,
  physicsLive: false,
  bands: { bass: 0, mid: 0, treble: 0, rms: 0, transient: 0 },
  anomaly: 0,
  timeScale: 1,
  fps: 60,
  particleCount: 0,
  depth: 0,
};
