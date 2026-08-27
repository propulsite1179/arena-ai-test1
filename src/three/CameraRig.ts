import * as THREE from 'three';
import { runtime } from '../systems/runtime';
import { interaction } from '../systems/interaction';

/**
 * CameraRig — a cinematic dolly. The camera and its focus both ride
 * Catmull-Rom splines parameterised by global progress, with damped
 * pointer parallax, focal-length changes per zone and target smoothing.
 * No handheld shake: movement reads as a deliberate tracking shot.
 */

const PATH = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(0, 0.6, 12),
    new THREE.Vector3(0, 0.3, 2),
    new THREE.Vector3(0.6, 0.1, -20),
    new THREE.Vector3(0.2, 0.4, -34),
    new THREE.Vector3(-5, 3.5, -66),
    new THREE.Vector3(7, -3.5, -118),
    new THREE.Vector3(-7.5, 2.0, -168),
    new THREE.Vector3(2.5, 0.5, -212),
    new THREE.Vector3(-4, 1.5, -256),
    new THREE.Vector3(0, 0.2, -288),
    new THREE.Vector3(0, 0, -318),
    new THREE.Vector3(-3, 1.2, -326),
    new THREE.Vector3(0, 0.2, -336),
    new THREE.Vector3(3, 0.6, -342),
    new THREE.Vector3(1.5, 0.4, -390),
    new THREE.Vector3(2.5, 0, -408),
    new THREE.Vector3(0, 0, -430),
    new THREE.Vector3(-3.5, 1.5, -462),
    new THREE.Vector3(1.5, -0.8, -492),
    new THREE.Vector3(0, 0, -516),
    new THREE.Vector3(0, 0, -538),
  ],
  false,
  'centripetal',
);

interface FocusOverride {
  start: number;
  end: number;
  target: THREE.Vector3;
}

/** hard focus points — the camera keeps its eye on these while passing */
const FOCUS: FocusOverride[] = [
  { start: 0.0, end: 0.16, target: new THREE.Vector3(0, 0, -14) },
  { start: 0.44, end: 0.5, target: new THREE.Vector3(0, 0, -302) },
  { start: 0.51, end: 0.615, target: new THREE.Vector3(0, -1.5, -352) },
  { start: 0.63, end: 0.74, target: new THREE.Vector3(0, 0, -430) },
  { start: 0.86, end: 1.0, target: new THREE.Vector3(0, 0, -560) },
];

function fovAt(p: number): number {
  // slow push-ins: wider in the monumental world, tighter at intimate moments
  let fov = 55;
  if (p < 0.1) fov = 46 + p * 40; // slow push toward NULL
  else if (p < 0.2) fov = 50 + (p - 0.1) * 140; // membrane stretch
  else if (p < 0.34) fov = 64; // monumental
  else if (p < 0.5) fov = 55;
  else if (p < 0.63) fov = 58;
  else if (p < 0.74) fov = 52;
  else if (p < 0.86) fov = 60 + (p - 0.74) * 40; // instability widens
  else fov = 65 - (p - 0.86) * 120; // singularity crush
  return fov;
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly smoothLook = new THREE.Vector3(0, 0, -14);
  private readonly parallax = new THREE.Vector2();
  private readonly tmp = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly upOffset = new THREE.Vector3();
  reducedMotion = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.1, 900);
    this.camera.position.set(0, 0.6, 12);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    const p = runtime.progress;
    PATH.getPoint(THREE.MathUtils.clamp(p, 0, 1), this.pos);

    // default focus: a point further along the path
    PATH.getPoint(THREE.MathUtils.clamp(p + 0.02, 0, 1), this.look);

    // blend toward hard focus targets
    for (const f of FOCUS) {
      if (p >= f.start - 0.03 && p <= f.end + 0.03) {
        const inBlend = THREE.MathUtils.smoothstep(p, f.start - 0.03, f.start + 0.01);
        const outBlend = 1 - THREE.MathUtils.smoothstep(p, f.end - 0.01, f.end + 0.03);
        const w = Math.min(inBlend, outBlend);
        this.look.lerp(f.target, w);
      }
    }

    // damped pointer parallax (disabled for reduced motion)
    const px = this.reducedMotion ? 0 : interaction.pointer.nx;
    const py = this.reducedMotion ? 0 : interaction.pointer.ny;
    const k = 1 - Math.exp(-dt * 2.2);
    this.parallax.x += (px - this.parallax.x) * k;
    this.parallax.y += (py - this.parallax.y) * k;

    // parallax strength varies: intimate scenes react more
    const strength = p < 0.14 ? 0.9 : p < 0.86 ? 0.55 : 0.15;

    // apply parallax in camera-space right/up
    this.tmp.subVectors(this.look, this.pos).normalize();
    this.right.crossVectors(this.tmp, this.camera.up).normalize();
    this.upOffset.crossVectors(this.right, this.tmp).normalize();

    this.pos.addScaledVector(this.right, this.parallax.x * strength);
    this.pos.addScaledVector(this.upOffset, this.parallax.y * strength * 0.6);

    // damp actual camera position for weight/inertia
    const pk = 1 - Math.exp(-dt * (this.reducedMotion ? 14 : 5));
    this.camera.position.lerp(this.pos, pk);

    // target smoothing
    const lk = 1 - Math.exp(-dt * (this.reducedMotion ? 14 : 3.4));
    this.smoothLook.lerp(this.look, lk);
    this.camera.lookAt(this.smoothLook);

    // focal length
    const fov = fovAt(p);
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 2));
    this.camera.updateProjectionMatrix();

    runtime.depth = -this.camera.position.z;
  }
}
