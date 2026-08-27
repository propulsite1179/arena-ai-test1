import * as THREE from 'three';
import type RAPIER_API from '@dimforge/rapier3d-compat';
import { runtime } from '../systems/runtime';
import { interaction } from '../systems/interaction';

/**
 * GRAVITY FAILURE — a physical chamber at z ≈ -350.
 * The word MEMORY is built out of rigid letter blocks. As the visitor
 * moves through the zone, gravity decays 1.0 → -0.18 (letters float up),
 * then SYSTEM FAILURE slams it back and everything crashes down.
 * Letters can be flung with the pointer.
 */

type RAPIER = typeof RAPIER_API;

const WORD = 'MEMORY';
const CHAMBER_Z = -352;
const FLOOR_Y = -7;

interface Body {
  rb: RAPIER_API.RigidBody;
  mesh: THREE.Mesh;
  home: THREE.Vector3;
}

// Simple 5x7 pixel font for physical letters — each letter becomes a set of boxes
const GLYPHS: Record<string, string[]> = {
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
};

export class GravityChamber {
  readonly group: THREE.Group;
  private world: RAPIER_API.World | null = null;
  private rapier: RAPIER | null = null;
  private bodies: Body[] = [];
  private letterMesh: THREE.InstancedMesh | null = null;
  private debris: Body[] = [];
  private geo: THREE.BoxGeometry | null = null;
  private mat: THREE.MeshStandardMaterial | null = null;
  private debrisMat: THREE.MeshStandardMaterial | null = null;
  private floorGeo: THREE.PlaneGeometry | null = null;
  private floorMat: THREE.MeshStandardMaterial | null = null;
  private failed = false;
  private restored = false;
  private accumulator = 0;
  private dragged: RAPIER_API.RigidBody | null = null;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -CHAMBER_Z);
  private dragPoint = new THREE.Vector3();
  private dummy = new THREE.Object3D();
  private lights: THREE.Light[] = [];
  onFailure: (() => void) | null = null;
  grabbedCount = 0;

  constructor() {
    this.group = new THREE.Group();
    this.group.visible = false;
  }

  async init(): Promise<void> {
    const RAPIER = await import('@dimforge/rapier3d-compat');
    await RAPIER.init();
    this.rapier = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // invisible floor + walls
    const floorDesc = RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, FLOOR_Y - 0.5, CHAMBER_Z);
    this.world.createCollider(floorDesc);
    const ceil = RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, 16, CHAMBER_Z);
    this.world.createCollider(ceil);
    for (const [x, z] of [
      [-24, CHAMBER_Z],
      [24, CHAMBER_Z],
    ] as const) {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 30, 40).setTranslation(x, 0, z));
    }
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(40, 30, 0.5).setTranslation(0, 0, CHAMBER_Z - 20));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(40, 30, 0.5).setTranslation(0, 0, CHAMBER_Z + 20));

    // ---- letters as pixel-boxes -------------------------------------------
    const unit = 0.62;
    const letterGap = 1.1;
    const positions: THREE.Vector3[] = [];
    let cursorX = 0;
    const letterWidth = 5 * unit;
    const totalW = WORD.length * letterWidth + (WORD.length - 1) * letterGap;
    cursorX = -totalW / 2;

    for (const ch of WORD) {
      const glyph = GLYPHS[ch];
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] === '#') {
            positions.push(
              new THREE.Vector3(
                cursorX + col * unit,
                (6 - row) * unit - 1.2,
                CHAMBER_Z + (Math.random() - 0.5) * 0.15,
              ),
            );
          }
        }
      }
      cursorX += letterWidth + letterGap;
    }

    this.geo = new THREE.BoxGeometry(unit * 0.94, unit * 0.94, unit * 0.94);
    this.mat = new THREE.MeshStandardMaterial({
      color: 0xd9d8d2,
      metalness: 0.85,
      roughness: 0.32,
    });

    this.letterMesh = new THREE.InstancedMesh(this.geo, this.mat, positions.length);
    this.letterMesh.frustumCulled = false;
    this.group.add(this.letterMesh);

    positions.forEach((pos, i) => {
      const rbDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setLinearDamping(0.2)
        .setAngularDamping(0.4)
        .setCanSleep(true);
      const rb = this.world!.createRigidBody(rbDesc);
      const colDesc = RAPIER.ColliderDesc.cuboid(unit * 0.47, unit * 0.47, unit * 0.47)
        .setRestitution(0.35)
        .setFriction(0.7);
      this.world!.createCollider(colDesc, rb);
      // sleep initially so the word holds its shape
      rb.sleep();
      this.bodies.push({ rb, mesh: this.letterMesh as unknown as THREE.Mesh, home: pos.clone() });
      this.dummy.position.copy(pos);
      this.dummy.updateMatrix();
      this.letterMesh!.setMatrixAt(i, this.dummy.matrix);
    });
    this.letterMesh.instanceMatrix.needsUpdate = true;

    // a few loose silver monoliths to toss around
    this.debrisMat = new THREE.MeshStandardMaterial({ color: 0x8f8f8a, metalness: 0.9, roughness: 0.25 });
    for (let i = 0; i < 7; i++) {
      const w = 0.5 + Math.random() * 1.4;
      const h = 1 + Math.random() * 3.4;
      const d = 0.5 + Math.random() * 1.2;
      const g = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(g, this.debrisMat);
      const pos = new THREE.Vector3(
        (Math.random() - 0.5) * 26,
        FLOOR_Y + h / 2 + Math.random() * 2,
        CHAMBER_Z + (Math.random() - 0.5) * 16,
      );
      mesh.position.copy(pos);
      this.group.add(mesh);
      const rb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setLinearDamping(0.3),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setRestitution(0.3).setFriction(0.6),
        rb,
      );
      rb.sleep();
      this.debris.push({ rb, mesh, home: pos.clone() });
    }

    // chamber lighting — one hard key, one bone fill, one under-glow
    const key = new THREE.SpotLight(0xeeede7, 2600, 120, Math.PI / 4.2, 0.45, 1.5);
    key.position.set(-14, 16, CHAMBER_Z + 14);
    key.target.position.set(0, -2, CHAMBER_Z);
    this.group.add(key, key.target);
    const fill = new THREE.PointLight(0x8a8a86, 400, 90, 1.8);
    fill.position.set(12, 4, CHAMBER_Z + 10);
    this.group.add(fill);
    const under = new THREE.PointLight(0x55554f, 140, 60, 2.0);
    under.position.set(0, FLOOR_Y + 2.5, CHAMBER_Z - 6);
    this.group.add(under);
    this.lights.push(key, fill, under);

    // faint reflective floor plane so the slam reads spatially
    const floorGeo = new THREE.PlaneGeometry(70, 46);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0c0c0d,
      metalness: 0.9,
      roughness: 0.42,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR_Y, CHAMBER_Z);
    this.group.add(floor);
    this.floorGeo = floorGeo;
    this.floorMat = floorMat;

    runtime.physicsLive = true;
  }

  private gravityFor(local: number): number {
    // local 0..1 within GRAVITY FAILURE zone
    if (local < 0.15) return 1.0;
    if (local < 0.55) {
      // decay to -0.18
      const t = (local - 0.15) / 0.4;
      return 1.0 - t * 1.18;
    }
    if (local < 0.68) return -0.18;
    return 1.0; // restored (with a slam)
  }

  update(dt: number, camera: THREE.PerspectiveCamera, zoneLocal: number, inZone: boolean): void {
    if (!this.world || !this.rapier || !this.letterMesh) return;
    this.group.visible = runtime.progress > 0.44 && runtime.progress < 0.72;
    if (!this.group.visible) return;

    // gravity schedule
    const gMul = inZone ? this.gravityFor(zoneLocal) : 1.0;
    const gy = -9.81 * gMul;
    runtime.gravityY = gMul;
    this.world.gravity.y = gy;

    if (inZone && zoneLocal > 0.2 && zoneLocal < 0.68) {
      // wake everything so it can float
      if (!this.failed) {
        this.bodies.forEach((b) => b.rb.wakeUp());
        this.debris.forEach((b) => b.rb.wakeUp());
        this.failed = true;
      }
    }
    if (inZone && zoneLocal >= 0.68 && !this.restored) {
      // SYSTEM FAILURE — slam
      this.restored = true;
      this.bodies.forEach((b) => {
        b.rb.wakeUp();
        b.rb.applyImpulse({ x: (Math.random() - 0.5) * 0.4, y: -1.2 - Math.random(), z: (Math.random() - 0.5) * 0.4 }, true);
      });
      this.debris.forEach((b) => {
        b.rb.wakeUp();
        b.rb.applyImpulse({ x: (Math.random() - 0.5) * 4, y: -8, z: (Math.random() - 0.5) * 4 }, true);
      });
      this.onFailure?.();
    }

    // ---- pointer drag -------------------------------------------------------
    const ptr = interaction.pointer;
    this.ndc.set(ptr.nx, ptr.ny);
    this.raycaster.setFromCamera(this.ndc, camera);
    this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint);

    if (ptr.down && !this.dragged && this.dragPoint) {
      // find nearest dynamic body within grab radius
      let best: RAPIER_API.RigidBody | null = null;
      let bestD = 3.2;
      const consider = (b: Body): void => {
        const t = b.rb.translation();
        const d = Math.hypot(t.x - this.dragPoint.x, t.y - this.dragPoint.y);
        if (d < bestD) {
          bestD = d;
          best = b.rb;
        }
      };
      this.debris.forEach(consider);
      this.bodies.forEach(consider);
      if (best) {
        this.dragged = best;
        this.grabbedCount += 1;
      }
    }
    if (!ptr.down && this.dragged) {
      // fling with pointer velocity
      const fx = THREE.MathUtils.clamp(ptr.vx / 120, -14, 14);
      const fy = THREE.MathUtils.clamp(-ptr.vy / 120, -14, 14);
      this.dragged.setLinvel({ x: fx, y: fy, z: 0 }, true);
      this.dragged = null;
    }
    if (this.dragged) {
      const t = this.dragged.translation();
      const k = 14;
      this.dragged.setLinvel(
        {
          x: (this.dragPoint.x - t.x) * k,
          y: (this.dragPoint.y - t.y) * k,
          z: (CHAMBER_Z - t.z) * k * 0.4,
        },
        true,
      );
      this.dragged.wakeUp();
    }

    // ---- fixed-step simulation ----------------------------------------------
    this.accumulator += Math.min(dt, 0.05) * runtime.timeScale;
    const step = 1 / 60;
    this.world.timestep = step;
    let steps = 0;
    while (this.accumulator >= step && steps < 4) {
      this.world.step();
      this.accumulator -= step;
      steps++;
    }

    // ---- sync meshes ----------------------------------------------------------
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      const t = b.rb.translation();
      const r = b.rb.rotation();
      this.dummy.position.set(t.x, t.y, t.z);
      this.dummy.quaternion.set(r.x, r.y, r.z, r.w);
      this.dummy.updateMatrix();
      this.letterMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.letterMesh.instanceMatrix.needsUpdate = true;

    for (const b of this.debris) {
      const t = b.rb.translation();
      const r = b.rb.rotation();
      b.mesh.position.set(t.x, t.y, t.z);
      b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  dispose(): void {
    this.world?.free();
    this.world = null;
    this.geo?.dispose();
    this.mat?.dispose();
    this.debrisMat?.dispose();
    this.floorGeo?.dispose();
    this.floorMat?.dispose();
    this.debris.forEach((d) => (d.mesh as THREE.Mesh).geometry.dispose());
    this.lights.forEach((l) => l.dispose());
    runtime.physicsLive = false;
  }
}
