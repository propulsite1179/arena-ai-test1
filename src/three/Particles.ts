import * as THREE from 'three';
import { runtime } from '../systems/runtime';
import { interaction } from '../systems/interaction';

/**
 * ParticleSystem — a single draw call of N points whose positions morph
 * between five precomputed spatial states, driven entirely on the GPU:
 *
 *  S0  NULL halo         — orbiting shell around the entity
 *  S1  corridor dust     — sparse volume along the camera path
 *  S2  archive drift     — layered planes of slow dust
 *  S3  signal ring       — torus that breathes with the audio analysis
 *  S4  singularity       — full convergence into one point
 *
 * Pointer velocity repels, holding attracts, releasing pulses.
 */

const VERT = /* glsl */ `
attribute vec3 aS0;
attribute vec3 aS1;
attribute vec3 aS2;
attribute vec3 aS3;
attribute vec4 aSeed;

uniform float uTime;
uniform float uProgress;
uniform float uPixelRatio;
uniform vec3 uPointer;
uniform float uPointerSpeed;
uniform float uHold;
uniform float uImpulse;
uniform float uBass;
uniform float uTreble;
uniform float uRms;
uniform float uAnomaly;
uniform float uScrollVel;

varying float vAlpha;
varying float vSignal;

float ss(float a, float b, float x) {
  return smoothstep(a, b, x);
}

vec3 flow(vec3 p, float t, float amp) {
  return vec3(
    sin(p.y * 0.9 + t * 0.6 + aSeed.x * 6.28),
    sin(p.z * 0.7 + t * 0.5 + aSeed.y * 6.28),
    sin(p.x * 0.8 + t * 0.7 + aSeed.z * 6.28)
  ) * amp;
}

void main() {
  float p = uProgress;

  // ---- state weights ----------------------------------------------------
  float w0 = 1.0 - ss(0.10, 0.20, p);                    // NULL halo
  float w1 = ss(0.10, 0.20, p) * (1.0 - ss(0.30, 0.40, p)); // corridor dust
  float w2 = ss(0.30, 0.40, p) * (1.0 - ss(0.56, 0.66, p)); // archive drift
  float w3 = ss(0.56, 0.66, p) * (1.0 - ss(0.84, 0.905, p)); // signal ring
  float w4 = ss(0.84, 0.905, p);                          // singularity

  vec3 target = aS0 * w0 + aS1 * w1 + aS2 * w2 + aS3 * w3;

  // singularity: everything converges to one point, staggered per particle
  vec3 sing = vec3(0.0, 0.0, -560.0);
  float collapse = ss(0.0, 1.0, w4);
  float stagger = ss(0.0, 1.0, (collapse * 1.5) - aSeed.w * 0.5);
  target = mix(target, sing, stagger);

  // ---- organic motion ----------------------------------------------------
  float liveliness = 0.3 + uRms * 1.6 + uBass * 0.8;
  vec3 pos = target + flow(target, uTime, (0.16 + 0.24 * aSeed.x) * liveliness * (1.0 - stagger));

  // halo breathing with bass
  pos += normalize(target - vec3(0.0, 0.0, -14.0)) * uBass * 0.5 * w0;

  // scroll velocity smears the dust backwards slightly
  pos.z += uScrollVel * (14.0 + 26.0 * aSeed.y) * (w1 + w2);

  // ---- pointer forces (mostly near the NULL entity) ----------------------
  vec3 toPointer = pos - uPointer;
  float d = length(toPointer);
  float reach = 4.5;
  float infl = (1.0 - ss(0.0, reach, d)) * (w0 + 0.35 * w3);
  vec3 dir = toPointer / max(d, 0.001);
  // fast pointer repels
  pos += dir * infl * uPointerSpeed * 1.6;
  // holding attracts
  pos -= dir * infl * uHold * 2.4;
  // release pulse
  pos += dir * infl * uImpulse * 3.2;

  // ---- projection ---------------------------------------------------------
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  float dist = max(-mv.z, 0.5);
  float base = mix(0.9, 2.6, aSeed.z * aSeed.z);
  float twinkle = 0.75 + 0.25 * sin(uTime * (1.0 + aSeed.w * 3.0) + aSeed.x * 40.0);
  float treble = 1.0 + uTreble * 1.4 * (step(0.82, aSeed.y));
  gl_PointSize = base * twinkle * treble * uPixelRatio * (36.0 / dist);
  gl_PointSize = min(gl_PointSize, 7.0 * uPixelRatio);

  // fade far dust, brighten during singularity
  float depthFade = 1.0 - ss(60.0, 130.0, dist);
  vAlpha = (0.24 + 0.5 * aSeed.w) * depthFade;
  vAlpha *= 0.75 + uRms * 0.8;
  vAlpha *= 1.0 + stagger * 1.6;
  // during full collapse hide particles that have arrived
  float arrived = ss(0.985, 1.0, p);
  vAlpha *= 1.0 - arrived;

  vSignal = uAnomaly * step(0.965, aSeed.x);
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying float vAlpha;
varying float vSignal;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r = length(uv);
  float m = 1.0 - smoothstep(0.18, 0.5, r);
  if (m < 0.01) discard;
  vec3 bone = vec3(0.933, 0.929, 0.906);
  vec3 signal = vec3(1.0, 0.30, 0.0);
  vec3 col = mix(bone, signal, vSignal);
  gl_FragColor = vec4(col, vAlpha * m);
}
`;

function fillStates(
  count: number,
  rand: () => number,
): { s0: Float32Array; s1: Float32Array; s2: Float32Array; s3: Float32Array; seed: Float32Array } {
  const s0 = new Float32Array(count * 3);
  const s1 = new Float32Array(count * 3);
  const s2 = new Float32Array(count * 3);
  const s3 = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const i4 = i * 4;

    // S0 — spherical halo around the entity at (0,0,-14)
    {
      const r = 2.2 + Math.pow(rand(), 1.8) * 6.5;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      s0[i3] = r * Math.sin(phi) * Math.cos(theta);
      s0[i3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.85;
      s0[i3 + 2] = -14 + r * Math.cos(phi);
    }

    // S1 — corridor dust: long volume from z -30 to -280
    {
      const z = -30 - rand() * 250;
      const spread = 10 + rand() * 26;
      const a = rand() * Math.PI * 2;
      s1[i3] = Math.cos(a) * spread;
      s1[i3 + 1] = (rand() - 0.5) * 34;
      s1[i3 + 2] = z;
    }

    // S2 — archive drift: layered slabs from z -170 to -330
    {
      const layer = Math.floor(rand() * 7);
      const z = -175 - layer * 24 - rand() * 8;
      s2[i3] = (rand() - 0.5) * 60;
      s2[i3 + 1] = (rand() - 0.5) * 36;
      s2[i3 + 2] = z;
    }

    // S3 — signal torus at z=-420
    {
      const R = 10 + rand() * 1.6;
      const rr = Math.pow(rand(), 2) * 3.4;
      const a = rand() * Math.PI * 2;
      const b = rand() * Math.PI * 2;
      s3[i3] = Math.cos(a) * (R + Math.cos(b) * rr);
      s3[i3 + 1] = Math.sin(b) * rr * 1.4;
      s3[i3 + 2] = -420 + Math.sin(a) * (R + Math.cos(b) * rr);
    }

    seed[i4] = rand();
    seed[i4 + 1] = rand();
    seed[i4 + 2] = rand();
    seed[i4 + 3] = rand();
  }

  return { s0, s1, s2, s3, seed };
}

export class ParticleSystem {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.BufferGeometry;
  private readonly pointerWorld = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 14);
  private readonly ndc = new THREE.Vector2();
  private hold = 0;
  private lastProgress = 0;
  count: number;

  constructor(count: number, rand: () => number, pixelRatio: number) {
    this.count = count;
    const { s0, s1, s2, s3, seed } = fillStates(count, rand);

    this.geometry = new THREE.BufferGeometry();
    // `position` is required by three's raycast/bounds; alias S0
    this.geometry.setAttribute('position', new THREE.BufferAttribute(s0, 3));
    this.geometry.setAttribute('aS0', new THREE.BufferAttribute(s0, 3));
    this.geometry.setAttribute('aS1', new THREE.BufferAttribute(s1, 3));
    this.geometry.setAttribute('aS2', new THREE.BufferAttribute(s2, 3));
    this.geometry.setAttribute('aS3', new THREE.BufferAttribute(s3, 3));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -280), 340);

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uPointer: { value: new THREE.Vector3(0, 0, -14) },
        uPointerSpeed: { value: 0 },
        uHold: { value: 0 },
        uImpulse: { value: 0 },
        uBass: { value: 0 },
        uTreble: { value: 0 },
        uRms: { value: 0 },
        uAnomaly: { value: 0 },
        uScrollVel: { value: 0 },
      },
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    runtime.particleCount = count;
  }

  setPixelRatio(pr: number): void {
    this.material.uniforms.uPixelRatio.value = pr;
  }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera): void {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uProgress.value = runtime.progress;

    // pointer projected onto the entity plane (only meaningful early on)
    const ptr = interaction.pointer;
    this.ndc.set(ptr.nx, ptr.ny);
    this.raycaster.setFromCamera(this.ndc, camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, this.pointerWorld);
    if (hit) u.uPointer.value.copy(this.pointerWorld);

    const speedNorm = Math.min(1, ptr.speed / 2600);
    u.uPointerSpeed.value += (speedNorm - u.uPointerSpeed.value) * (1 - Math.exp(-dt * 6));

    const holdTarget = ptr.down ? Math.min(1, ptr.holdTime / 0.9) : 0;
    this.hold += (holdTarget - this.hold) * (1 - Math.exp(-dt * 5));
    u.uHold.value = this.hold;
    u.uImpulse.value = ptr.impulse;

    u.uBass.value = runtime.bands.bass;
    u.uTreble.value = runtime.bands.treble;
    u.uRms.value = runtime.bands.rms;
    u.uAnomaly.value = runtime.anomaly;

    const vel = (runtime.progress - this.lastProgress) / Math.max(dt, 1e-4);
    this.lastProgress = runtime.progress;
    u.uScrollVel.value += (THREE.MathUtils.clamp(vel * 8, -1, 1) - u.uScrollVel.value) * (1 - Math.exp(-dt * 4));
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
