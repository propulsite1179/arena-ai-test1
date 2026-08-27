export type QualityTier = 'ULTRA' | 'HIGH' | 'BALANCED' | 'MOBILE' | 'SAFE';

export interface Capabilities {
  webgl2: boolean;
  webgpu: boolean;
  dpr: number;
  touch: boolean;
  reducedMotion: boolean;
  width: number;
  height: number;
  tier: QualityTier;
}

export interface QualityProfile {
  particles: number;
  dpr: number;
  fog: boolean;
  postAA: boolean;
  structures: number;
  shards: number;
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  ULTRA: { particles: 140_000, dpr: 2, fog: true, postAA: true, structures: 220, shards: 900 },
  HIGH: { particles: 95_000, dpr: 1.75, fog: true, postAA: true, structures: 180, shards: 650 },
  BALANCED: { particles: 60_000, dpr: 1.35, fog: true, postAA: false, structures: 130, shards: 420 },
  MOBILE: { particles: 30_000, dpr: 1.25, fog: true, postAA: false, structures: 80, shards: 220 },
  SAFE: { particles: 12_000, dpr: 1, fog: false, postAA: false, structures: 50, shards: 100 },
};

function probeGPU(): { webgl2: boolean; renderer: string } {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return { webgl2: false, renderer: '' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    // free the context politely
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { webgl2: true, renderer };
  } catch {
    return { webgl2: false, renderer: '' };
  }
}

export function detectCapabilities(): Capabilities {
  const { webgl2, renderer } = probeGPU();
  const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 2;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const cores = navigator.hardwareConcurrency ?? 4;

  const softwareGL = /swiftshader|llvmpipe|software/i.test(renderer);

  let tier: QualityTier;
  if (!webgl2 || softwareGL) tier = 'SAFE';
  else if (touch || width < 820) tier = 'MOBILE';
  else if (cores >= 10 && dpr >= 1.5) tier = 'ULTRA';
  else if (cores >= 8) tier = 'HIGH';
  else tier = 'BALANCED';

  return { webgl2, webgpu, dpr, touch, reducedMotion, width, height, tier };
}
