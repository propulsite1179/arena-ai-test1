import * as THREE from 'three';
import { runtime } from '../systems/runtime';

/**
 * SIGNAL — a lone broadcasting monolith at the heart of the torus (z -430).
 * Its surface is an audio-reactive material: bass swells its aura, mids
 * ripple its faces, transients spike a light column into the fog.
 */

const VERT = /* glsl */ `
uniform float uTime;
uniform float uMid;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vLocal;

void main() {
  vLocal = position;
  vec3 pos = position;
  // mid frequencies ripple the surface laterally
  pos.x += sin(position.y * 3.0 + uTime * 2.0) * uMid * 0.14;
  pos.z += cos(position.y * 2.2 - uTime * 1.6) * uMid * 0.14;
  vNormal = normalMatrix * normal;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uBass;
uniform float uTransient;
uniform float uRms;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vLocal;

void main() {
  vec3 n = normalize(vNormal);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.0);

  vec3 bone = vec3(0.933, 0.929, 0.906);
  vec3 dark = vec3(0.05, 0.05, 0.052);

  // horizontal data lines climbing the monolith with RMS
  float line = smoothstep(0.94, 1.0, sin(vLocal.y * 9.0 - uTime * (1.0 + uRms * 6.0)));
  vec3 col = dark + bone * fresnel * (0.5 + uBass * 1.8);
  col += bone * line * (0.25 + uRms * 1.4);
  col += bone * uTransient * 0.8;

  gl_FragColor = vec4(col, 1.0);
}
`;

export class SignalMonolith {
  readonly group: THREE.Group;
  private mat: THREE.ShaderMaterial;
  private beam: THREE.Mesh;
  private beamMat: THREE.MeshBasicMaterial;
  private geoms: THREE.BufferGeometry[] = [];

  constructor() {
    this.group = new THREE.Group();
    this.group.position.set(0, -4, -430);

    const geo = new THREE.BoxGeometry(1.6, 16, 1.6);
    this.geoms.push(geo);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uTransient: { value: 0 },
        uRms: { value: 0 },
      },
    });
    const mono = new THREE.Mesh(geo, this.mat);
    mono.position.y = 8;
    this.group.add(mono);

    // transient light column
    const beamGeo = new THREE.CylinderGeometry(0.25, 0.8, 90, 12, 1, true);
    this.geoms.push(beamGeo);
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xeeede7,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(beamGeo, this.beamMat);
    this.beam.position.y = 55;
    this.group.add(this.beam);
  }

  update(time: number): void {
    const p = runtime.progress;
    this.group.visible = p > 0.56 && p < 0.9;
    if (!this.group.visible) return;
    const b = runtime.bands;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uBass.value = b.bass;
    this.mat.uniforms.uMid.value = b.mid;
    this.mat.uniforms.uTransient.value = b.transient;
    this.mat.uniforms.uRms.value = b.rms;
    this.beamMat.opacity = Math.min(0.35, b.transient * 0.5 + b.rms * 0.08);
    this.beam.scale.x = this.beam.scale.z = 0.6 + b.bass * 1.2;
  }

  dispose(): void {
    this.geoms.forEach((g) => g.dispose());
    this.mat.dispose();
    this.beamMat.dispose();
  }
}
