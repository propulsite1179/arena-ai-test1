import * as THREE from 'three';
import { runtime } from '../systems/runtime';

/**
 * INNER WORLD — impossible architecture. A single InstancedMesh of long
 * monolithic slabs arranged in loose orbital strata along the corridor
 * (z -40 → -300), silhouetted against fog. Custom shader gives them a
 * matte concrete face with a razor-thin emissive seam, and handles the
 * COLLAPSE zone: instances shred into wireframe-like scan bands and fade.
 */

const VERT = /* glsl */ `
attribute float aRand;
uniform float uTime;
uniform float uProgress;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vRand;
varying vec3 vLocal;

void main() {
  vRand = aRand;
  vLocal = position;
  vec4 world = instanceMatrix * vec4(position, 1.0);

  // slow monumental drift
  float drift = sin(uTime * 0.05 + aRand * 6.28) * (0.6 + aRand);
  world.y += drift;

  // collapse: structures shear apart after p 0.74
  float collapse = smoothstep(0.74, 0.88, uProgress);
  float chaos = collapse * aRand;
  world.xyz += vec3(
    sin(aRand * 40.0 + uTime * 0.7),
    cos(aRand * 31.0 + uTime * 0.5),
    sin(aRand * 17.0)
  ) * chaos * 26.0;

  vWorldPos = (modelMatrix * world).xyz;
  vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * world;
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uProgress;
uniform vec3 uCamPos;
uniform float uRms;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vRand;
varying vec3 vLocal;

void main() {
  vec3 n = normalize(vNormal);

  // single dramatic key light from above-left, plus deep ambient
  vec3 keyDir = normalize(vec3(-0.4, 1.0, 0.25));
  float key = max(dot(n, keyDir), 0.0);
  // secondary cool rim from below-right for silhouette separation
  float rim2 = max(dot(n, normalize(vec3(0.6, -0.4, -0.6))), 0.0);
  float ambient = 0.10;

  vec3 concrete = vec3(0.16, 0.16, 0.165);
  vec3 bone = vec3(0.933, 0.929, 0.906);

  vec3 col = concrete * (ambient + key * 1.1 + rim2 * 0.25);

  // fresnel silver edge
  vec3 viewDir = normalize(uCamPos - vWorldPos);
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.6);
  col += vec3(0.45, 0.45, 0.44) * fresnel * 0.85;

  // razor-thin emissive seam along the length of the slab
  float seam = smoothstep(0.485, 0.5, abs(fract(vLocal.y * 0.5 + 0.5) - 0.5) * 2.0);
  float seamPulse = 0.35 + 0.65 * smoothstep(0.6, 1.0, sin(uTime * 0.3 + vRand * 20.0) * 0.5 + 0.5);
  col += bone * seam * seamPulse * (0.6 + uRms * 1.2);

  // COLLAPSE: scan bands eat the material away
  float collapse = smoothstep(0.74, 0.86, uProgress);
  if (collapse > 0.001) {
    float band = step(0.5, fract(vWorldPos.y * (2.0 + vRand * 6.0) + uTime * (0.5 + vRand)));
    float eaten = step(band * 0.9 + 0.05, collapse * (0.6 + vRand * 0.6));
    if (eaten > 0.5) discard;
    col += bone * collapse * 0.15;
  }

  // distance fog toward void black
  float dist = length(uCamPos - vWorldPos);
  float fog = 1.0 - exp(-dist * 0.0085);
  col = mix(col, vec3(0.02, 0.02, 0.021), fog);

  gl_FragColor = vec4(col, 1.0);
}
`;

export class InnerWorld {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.BoxGeometry;

  constructor(count: number, rand: () => number) {
    this.geometry = new THREE.BoxGeometry(1, 1, 1);

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uCamPos: { value: new THREE.Vector3() },
        uRms: { value: 0 },
      },
    });

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, count);
    this.mesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const rands = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      // two bands: the corridor (70%) and the deep field around the signal
      // and collapse zones (30%) so the shredding happens on-screen.
      const deep = i % 10 >= 7;
      const z = deep ? -365 - rand() * 165 : -40 - rand() * 270;
      const ring = rand();
      const radius = (deep ? 22 : 16) + Math.pow(ring, 1.6) * 70;
      const angle = rand() * Math.PI * 2;

      dummy.position.set(
        Math.cos(angle) * radius,
        (rand() - 0.5) * 70,
        z,
      );

      const monumental = rand() > 0.72;
      const h = monumental ? 60 + rand() * 160 : 6 + rand() * 26;
      const w = monumental ? 3 + rand() * 9 : 0.8 + rand() * 3.4;
      const d = monumental ? 3 + rand() * 9 : 0.8 + rand() * 3.4;
      dummy.scale.set(w, h, d);

      dummy.rotation.set(
        rand() > 0.85 ? (rand() - 0.5) * 0.5 : 0,
        rand() * Math.PI,
        rand() > 0.9 ? (rand() - 0.5) * 0.4 : 0,
      );

      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
      rands[i] = rand();
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.geometry.setAttribute('aRand', new THREE.InstancedBufferAttribute(rands, 1));
  }

  update(time: number, camPos: THREE.Vector3): void {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uProgress.value = runtime.progress;
    u.uCamPos.value.copy(camPos);
    u.uRms.value = runtime.bands.rms;
    // hide entirely before descent and after singularity
    this.mesh.visible = runtime.progress > 0.1 && runtime.progress < 0.945;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
