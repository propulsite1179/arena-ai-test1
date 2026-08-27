import * as THREE from 'three';
import { runtime } from '../systems/runtime';
import { interaction } from '../systems/interaction';

/**
 * NULL — the entity. A displaced icosahedral shell of liquid metal wrapped
 * around an emissive core, with a slow-orbiting cage of filaments.
 * It breathes with audio RMS, leans toward the pointer, and dissolves
 * into wireframe as the visitor passes through it (DESCENT).
 */

const SHELL_VERT = /* glsl */ `
uniform float uTime;
uniform float uAudio;
uniform float uBass;
uniform vec3 uLean;
uniform float uDissolve;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vDisp;

// --- simplex-ish value noise, cheap ---
vec3 hash3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)),
           dot(p, vec3(269.5, 183.3, 246.1)),
           dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123) * 2.0 - 1.0;
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dot(hash3(i), f),
            dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
        mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)),
            dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
    mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)),
            dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
        mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)),
            dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.02;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 n = normalize(position);
  float t = uTime * 0.22;
  float d = fbm(n * 2.4 + vec3(t, t * 0.7, -t * 0.5));
  d += fbm(n * 6.0 - vec3(t * 0.4)) * 0.25;
  float breathe = 1.0 + uAudio * 0.4 + uBass * 0.25;
  float disp = d * 0.5 * breathe;

  // lean toward pointer
  float leanW = max(0.0, dot(n, normalize(uLean + vec3(0.0001))));
  disp += leanW * length(uLean) * 0.35;

  vec3 pos = position + n * disp;
  vDisp = d;
  vNormal = normalMatrix * n;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SHELL_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uDissolve;
uniform float uAudio;
uniform float uAnomaly;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vDisp;

void main() {
  vec3 n = normalize(vNormal);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.4);

  vec3 bone = vec3(0.933, 0.929, 0.906);
  vec3 silver = vec3(0.62, 0.62, 0.60);
  vec3 deep = vec3(0.04, 0.04, 0.045);
  vec3 signal = vec3(1.0, 0.30, 0.0);

  // metallic ramp from displacement — deep valleys, molten silver ridges
  float ridge = smoothstep(-0.3, 0.6, vDisp);
  vec3 col = mix(deep, silver, ridge);
  // hard specular from a fixed key light for liquid-metal glints
  vec3 keyDir = normalize(vec3(-0.5, 0.8, 0.6));
  vec3 h = normalize(keyDir + viewDir);
  float spec = pow(max(dot(n, h), 0.0), 42.0);
  col += bone * spec * 1.6;
  col += bone * fresnel * (1.25 + uAudio * 1.6);

  // faint moving iridescent striations
  float stria = sin(vWorldPos.y * 14.0 + uTime * 0.8 + vDisp * 10.0);
  col += vec3(0.09) * smoothstep(0.8, 1.0, stria) * ridge;

  // anomaly tint
  col = mix(col, signal, uAnomaly * fresnel * 0.85);

  // dissolve into nothing as camera crosses
  float a = 1.0 - uDissolve;
  a *= 0.92;

  gl_FragColor = vec4(col, a);
}
`;

const CORE_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uAudio;
varying vec3 vNormal;
varying vec3 vWorldPos;

void main() {
  vec3 n = normalize(vNormal);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 1.4);
  float pulse = 0.75 + 0.25 * sin(uTime * 1.4) + uAudio * 0.9;
  vec3 col = vec3(0.933, 0.929, 0.906) * (0.55 + rim * 1.6) * pulse;
  gl_FragColor = vec4(col, 0.85);
}
`;

const CORE_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vNormal = normalMatrix * normal;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export class NullEntity {
  readonly group: THREE.Group;
  private readonly shellMat: THREE.ShaderMaterial;
  private readonly coreMat: THREE.ShaderMaterial;
  private readonly wireMat: THREE.MeshBasicMaterial;
  private readonly filaments: THREE.LineSegments;
  private readonly lean = new THREE.Vector3();
  private readonly geoms: THREE.BufferGeometry[] = [];

  constructor() {
    this.group = new THREE.Group();
    this.group.position.set(0, 0, -14);

    const shellGeo = new THREE.IcosahedronGeometry(2.1, 48);
    this.geoms.push(shellGeo);

    this.shellMat = new THREE.ShaderMaterial({
      vertexShader: SHELL_VERT,
      fragmentShader: SHELL_FRAG,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uAudio: { value: 0 },
        uBass: { value: 0 },
        uLean: { value: this.lean },
        uDissolve: { value: 0 },
        uAnomaly: { value: 0 },
      },
    });
    const shell = new THREE.Mesh(shellGeo, this.shellMat);
    this.group.add(shell);

    // wireframe ghost revealed during dissolve
    const wireGeo = new THREE.IcosahedronGeometry(2.14, 3);
    this.geoms.push(wireGeo);
    this.wireMat = new THREE.MeshBasicMaterial({
      color: 0xeeede7,
      wireframe: true,
      transparent: true,
      opacity: 0,
    });
    this.group.add(new THREE.Mesh(wireGeo, this.wireMat));

    // inner core
    const coreGeo = new THREE.IcosahedronGeometry(0.7, 16);
    this.geoms.push(coreGeo);
    this.coreMat = new THREE.ShaderMaterial({
      vertexShader: CORE_VERT,
      fragmentShader: CORE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uAudio: { value: 0 } },
    });
    this.group.add(new THREE.Mesh(coreGeo, this.coreMat));

    // orbiting filament cage
    const filGeo = new THREE.BufferGeometry();
    const filCount = 90;
    const pos = new Float32Array(filCount * 2 * 3);
    for (let i = 0; i < filCount; i++) {
      const a = (i / filCount) * Math.PI * 2;
      const r1 = 2.9 + Math.sin(i * 7.3) * 0.5;
      const r2 = r1 + 0.9 + Math.sin(i * 3.1) * 0.6;
      const tilt = Math.sin(i * 1.7) * 0.8;
      pos[i * 6] = Math.cos(a) * r1;
      pos[i * 6 + 1] = Math.sin(a * 2.0) * tilt;
      pos[i * 6 + 2] = Math.sin(a) * r1;
      pos[i * 6 + 3] = Math.cos(a) * r2;
      pos[i * 6 + 4] = Math.sin(a * 2.0) * tilt * 1.4;
      pos[i * 6 + 5] = Math.sin(a) * r2;
    }
    filGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geoms.push(filGeo);
    this.filaments = new THREE.LineSegments(
      filGeo,
      new THREE.LineBasicMaterial({ color: 0xeeede7, transparent: true, opacity: 0.14 }),
    );
    this.group.add(this.filaments);
  }

  update(dt: number, time: number): void {
    const p = runtime.progress;
    this.shellMat.uniforms.uTime.value = time;
    this.shellMat.uniforms.uAudio.value = runtime.bands.rms;
    this.shellMat.uniforms.uBass.value = runtime.bands.bass;
    this.shellMat.uniforms.uAnomaly.value = runtime.anomaly;
    this.coreMat.uniforms.uTime.value = time;
    this.coreMat.uniforms.uAudio.value = runtime.bands.rms;

    // pointer lean (world-space xy toward pointer)
    const target = 0.6;
    this.lean.x += (interaction.pointer.nx * target - this.lean.x) * (1 - Math.exp(-dt * 2.5));
    this.lean.y += (interaction.pointer.ny * target - this.lean.y) * (1 - Math.exp(-dt * 2.5));

    // dissolve while camera crosses (progress 0.12 → 0.2)
    const dissolve = THREE.MathUtils.smoothstep(p, 0.115, 0.185);
    this.shellMat.uniforms.uDissolve.value = dissolve;
    this.wireMat.opacity = Math.sin(dissolve * Math.PI) * 0.5;

    this.filaments.rotation.y = time * 0.06;
    this.filaments.rotation.x = Math.sin(time * 0.11) * 0.18;
    (this.filaments.material as THREE.LineBasicMaterial).opacity =
      (0.10 + runtime.bands.mid * 0.25) * (1 - dissolve);

    this.group.rotation.y = time * 0.05;
    const visible = p < 0.24;
    this.group.visible = visible;
  }

  dispose(): void {
    this.geoms.forEach((g) => g.dispose());
    this.shellMat.dispose();
    this.coreMat.dispose();
    this.wireMat.dispose();
    (this.filaments.material as THREE.Material).dispose();
  }
}
