import * as THREE from 'three';
import { runtime } from '../systems/runtime';
import { interaction } from '../systems/interaction';

/**
 * MEMORY ARCHIVE — recovered fragments floating as architectural surfaces
 * between z -180 and -330. Each plate runs a liquid-image shader:
 *  - proximity wakes the image (grayscale → tonal life, subtle flow)
 *  - pointer hover bends the surface toward the visitor
 *  - COLLAPSE shreds plates into scan bands
 *
 * One plate is the PORTAL: as the camera approaches, the image splits into
 * depth slices that separate, and the camera passes straight through it
 * into the gravity chamber.
 */

const PLATE_VERT = /* glsl */ `
uniform float uTime;
uniform float uHover;
uniform float uProximity;
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec3 pos = position;
  // gentle breathing curvature; hover pushes the centre toward the camera
  float r = length(uv - 0.5);
  pos.z += sin(uTime * 0.4 + r * 6.0) * 0.05 * uProximity;
  pos.z += (1.0 - smoothstep(0.0, 0.7, r)) * uHover * 0.9;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const PLATE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform float uTime;
uniform float uProximity;
uniform float uHover;
uniform float uCollapse;
uniform float uRand;
uniform float uRms;

varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  // liquid flow — stronger when close
  vec2 uv = vUv;
  float flow = uProximity * 0.006 + uHover * 0.012;
  uv += vec2(
    sin(uv.y * 18.0 + uTime * 0.8 + uRand * 10.0),
    cos(uv.x * 16.0 - uTime * 0.6)
  ) * flow;

  vec4 tex = texture2D(uMap, uv);

  // sleeping plates are dim and cold; proximity wakes them
  float wake = 0.42 + uProximity * 0.95 + uHover * 0.35 + uRms * 0.3;
  vec3 col = tex.rgb * wake;

  // thin bone frame
  float frame = step(0.985, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0);
  col = mix(col, vec3(0.933, 0.929, 0.906) * (0.4 + uProximity * 0.6), frame);

  // collapse shredding
  if (uCollapse > 0.001) {
    float band = fract(vUv.y * (8.0 + uRand * 20.0) + uTime * (0.2 + uRand));
    if (step(0.5, band) * 0.95 < uCollapse * (0.5 + uRand * 0.7)) {
      // displaced band ghost
      col *= 0.25;
      if (uCollapse > 0.55 + uRand * 0.4) discard;
    }
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

const PORTAL_SLICE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform float uSlice;     // 0..1 which depth slice
uniform float uSeparate;  // 0..1 how far slices have separated
uniform float uTime;
varying vec2 vUv;

void main() {
  vec4 tex = texture2D(uMap, vUv);
  float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));

  // slice mask by luminance band — bright parts live on near slices
  float band = 1.0 / 7.0;
  float lo = uSlice - band * 0.9;
  float hi = uSlice + band * 0.9;
  float m = smoothstep(lo, uSlice, lum) * (1.0 - smoothstep(uSlice, hi, lum));
  // keep everything on the base slice until separation begins
  float base = 1.0 - step(0.01, uSeparate);
  float alpha = max(m, base * step(abs(uSlice - 0.5), 0.08));

  if (alpha < 0.03) discard;

  vec3 col = tex.rgb * (0.5 + uSeparate * 0.9);
  // slices glow faintly at their cut edges
  col += vec3(0.933, 0.929, 0.906) * m * uSeparate * 0.35;

  gl_FragColor = vec4(col, alpha);
}
`;

interface Plate {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  rand: number;
  center: THREE.Vector3;
}

const SLICES = 7;

export class MemoryArchive {
  readonly group: THREE.Group;
  private plates: Plate[] = [];
  private portalGroup: THREE.Group;
  private portalMats: THREE.ShaderMaterial[] = [];
  private geoms: THREE.BufferGeometry[] = [];
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private hoverTargets = new Map<THREE.Mesh, number>();
  approachedPlates = new Set<number>();

  constructor(textures: THREE.Texture[], portalTexture: THREE.Texture, rand: () => number) {
    this.group = new THREE.Group();

    // ------- floating plates ------------------------------------------------
    const placements: { pos: THREE.Vector3; size: [number, number]; ry: number }[] = [];
    const count = Math.min(26, textures.length * 5);
    for (let i = 0; i < count; i++) {
      const z = -182 - rand() * 145;
      const side = rand() > 0.5 ? 1 : -1;
      const x = side * (7 + rand() * 26);
      const y = (rand() - 0.5) * 26;
      const monumental = rand() > 0.8;
      const w = monumental ? 18 + rand() * 26 : 3 + rand() * 7;
      const h = w * (0.62 + rand() * 0.5);
      placements.push({
        pos: new THREE.Vector3(x, y, z),
        size: [w, h],
        ry: side * -(0.35 + rand() * 0.55),
      });
    }

    placements.forEach((pl, i) => {
      const tex = textures[i % textures.length];
      const geo = new THREE.PlaneGeometry(pl.size[0], pl.size[1], 24, 24);
      this.geoms.push(geo);
      const mat = new THREE.ShaderMaterial({
        vertexShader: PLATE_VERT,
        fragmentShader: PLATE_FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          uMap: { value: tex },
          uTime: { value: 0 },
          uProximity: { value: 0 },
          uHover: { value: 0 },
          uCollapse: { value: 0 },
          uRand: { value: rand() },
          uRms: { value: 0 },
        },
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pl.pos);
      mesh.rotation.y = pl.ry;
      this.group.add(mesh);
      this.plates.push({ mesh, material: mat, rand: rand(), center: pl.pos.clone() });
      this.hoverTargets.set(mesh, 0);
    });

    // ------- the portal -------------------------------------------------------
    this.portalGroup = new THREE.Group();
    this.portalGroup.position.set(0, 0, -302);
    const pw = 22;
    const ph = 14;
    for (let s = 0; s < SLICES; s++) {
      const geo = new THREE.PlaneGeometry(pw, ph);
      this.geoms.push(geo);
      const mat = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: PORTAL_SLICE_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uMap: { value: portalTexture },
          uSlice: { value: s / (SLICES - 1) },
          uSeparate: { value: 0 },
          uTime: { value: 0 },
        },
      });
      const mesh = new THREE.Mesh(geo, mat);
      // slice 1 (brightest) sits nearest the camera when separated
      mesh.position.z = 0;
      mesh.renderOrder = 10 + s;
      this.portalGroup.add(mesh);
      this.portalMats.push(mat);
    }
    this.group.add(this.portalGroup);
  }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera): void {
    const p = runtime.progress;
    const visible = p > 0.28 && p < 0.9;
    this.group.visible = visible;
    if (!visible) return;

    const collapse = THREE.MathUtils.smoothstep(p, 0.74, 0.86);

    // hover raycast (throttled by cheap distance check)
    this.ndc.set(interaction.pointer.nx, interaction.pointer.ny);
    this.raycaster.setFromCamera(this.ndc, camera);
    let hovered: THREE.Mesh | null = null;
    if (p > 0.32 && p < 0.56) {
      const meshes = this.plates
        .filter((pl) => Math.abs(pl.center.z - camera.position.z) < 80)
        .map((pl) => pl.mesh);
      const hits = this.raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) hovered = hits[0].object as THREE.Mesh;
    }

    for (let i = 0; i < this.plates.length; i++) {
      const pl = this.plates[i];
      const u = pl.material.uniforms;
      u.uTime.value = time;
      u.uCollapse.value = collapse;
      u.uRms.value = runtime.bands.rms;

      const dist = pl.center.distanceTo(camera.position);
      const prox = 1 - THREE.MathUtils.smoothstep(dist, 10, 55);
      u.uProximity.value += (prox - u.uProximity.value) * (1 - Math.exp(-dt * 3));
      if (prox > 0.75) this.approachedPlates.add(i);

      const hoverTarget = pl.mesh === hovered ? 1 : 0;
      u.uHover.value += (hoverTarget - u.uHover.value) * (1 - Math.exp(-dt * 5));

      // plates slowly rotate to face the passing camera, weighted by proximity
      pl.mesh.rotation.x = Math.sin(time * 0.1 + pl.rand * 10) * 0.04;
    }

    // ------- portal separation driven by camera approach ---------------------
    // camera crosses z=-302 around p~0.5
    const camZ = camera.position.z;
    const distToPortal = camZ - -302; // positive while in front
    const separate = THREE.MathUtils.clamp(1 - distToPortal / 70, 0, 1);
    for (let s = 0; s < SLICES; s++) {
      const mat = this.portalMats[s];
      mat.uniforms.uSeparate.value = separate;
      mat.uniforms.uTime.value = time;
      const mesh = this.portalGroup.children[s] as THREE.Mesh;
      // slices spread over 26 units of depth as visitor approaches
      const slice = s / (SLICES - 1);
      mesh.position.z = separate * (slice - 0.15) * 26;
      const scale = 1 + separate * slice * 0.6;
      mesh.scale.set(scale, scale, 1);
    }
    this.portalGroup.visible = p > 0.34 && p < 0.56;
  }

  dispose(): void {
    this.geoms.forEach((g) => g.dispose());
    this.plates.forEach((pl) => pl.material.dispose());
    this.portalMats.forEach((m) => m.dispose());
  }
}
