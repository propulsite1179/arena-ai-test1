import * as THREE from 'three';
import { CameraRig } from './CameraRig';
import { ParticleSystem } from './Particles';
import { NullEntity } from './NullEntity';
import { InnerWorld } from './InnerWorld';
import { MemoryArchive } from './MemoryArchive';
import { GravityChamber } from './GravityChamber';
import { SignalMonolith } from './SignalMonolith';
import { runtime } from '../systems/runtime';
import { interaction } from '../systems/interaction';
import { timeline, ZONES, zoneLocal } from '../systems/timeline';
import { session } from '../systems/session';
import { audio } from '../audio/AudioEngine';
import { QUALITY_PROFILES, type QualityTier } from '../systems/capabilities';
import type { LoadedAssets } from '../systems/assets';

/**
 * ExperienceManager — owns the renderer, scene graph, render loop and the
 * adaptive performance governor. React never touches per-frame state.
 */

export interface ExperienceEvents {
  onZoneChange: (zone: number) => void;
  onSingularity: () => void;
  onGravityFailure: () => void;
}

export class Experience {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly rig: CameraRig;
  private particles: ParticleSystem;
  private entity: NullEntity;
  private world: InnerWorld;
  private archive: MemoryArchive;
  private chamber: GravityChamber;
  private monolith: SignalMonolith;
  private lastFrameT = 0;
  private elapsedT = 0;
  private raf = 0;
  private lastZone = -1;
  private events: ExperienceEvents;
  private fpsSamples: number[] = [];
  private fpsTimer = 0;
  private quality: QualityTier;
  private qualityAuto = true;
  private baseDpr: number;
  private currentDprScale = 1;
  private singularityFired = false;
  private disposed = false;
  private camDir = new THREE.Vector3();
  private startTime = performance.now();
  private hidden = false;
  private anomalyTimer = 0;
  reducedMotion = false;

  constructor(
    canvas: HTMLCanvasElement,
    assets: LoadedAssets,
    quality: QualityTier,
    events: ExperienceEvents,
  ) {
    this.events = events;
    this.quality = quality;
    const profile = QUALITY_PROFILES[quality];
    this.baseDpr = Math.min(window.devicePixelRatio || 1, profile.dpr);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: profile.postAA,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setClearColor(0x050505, 1);
    this.renderer.setPixelRatio(this.baseDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.fog = profile.fog ? new THREE.FogExp2(0x050505, 0.011) : null;

    this.rig = new CameraRig(window.innerWidth / window.innerHeight);

    const rand = session.rng();
    this.particles = new ParticleSystem(profile.particles, rand, this.baseDpr);
    this.scene.add(this.particles.points);

    this.entity = new NullEntity();
    this.scene.add(this.entity.group);

    this.world = new InnerWorld(profile.structures, rand);
    this.scene.add(this.world.mesh);

    this.archive = new MemoryArchive(assets.memoryTextures, assets.portalTexture, rand);
    this.scene.add(this.archive.group);

    this.monolith = new SignalMonolith();
    this.scene.add(this.monolith.group);

    this.chamber = new GravityChamber();
    this.chamber.onFailure = () => {
      audio.impact();
      this.events.onGravityFailure();
    };
    this.scene.add(this.chamber.group);
    // physics loads lazily — never blocks first paint
    void this.chamber.init();

    // ambient minimum so silhouettes read
    const amb = new THREE.AmbientLight(0x1a1a1c, 1.2);
    this.scene.add(amb);

    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);

    // NULL typed → anomaly flash
    interaction.on('null-typed', () => {
      this.anomalyTimer = 4;
      session.markAnomaly();
      audio.blip(0.4);
    });
  }

  setQuality(q: QualityTier, auto: boolean): void {
    this.qualityAuto = auto;
    if (q === this.quality) return;
    this.quality = q;
    const profile = QUALITY_PROFILES[q];
    this.baseDpr = Math.min(window.devicePixelRatio || 1, profile.dpr);
    this.renderer.setPixelRatio(this.baseDpr * this.currentDprScale);
    this.scene.fog = profile.fog ? new THREE.FogExp2(0x050505, 0.011) : null;
  }

  start(): void {
    this.lastFrameT = performance.now();
    this.startTime = performance.now();
    this.loop();
  }

  get elapsedSeconds(): number {
    return (performance.now() - this.startTime) / 1000;
  }

  get archiveTouches(): number {
    return this.archive.approachedPlates.size;
  }

  get objectsGrabbed(): number {
    return this.chamber.grabbedCount;
  }

  /** allow the ending to fire again after ENTER AGAIN */
  resetSingularity(): void {
    this.singularityFired = false;
  }

  private onResize = (): void => {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.rig.resize(window.innerWidth / window.innerHeight);
  };

  private onVisibility = (): void => {
    this.hidden = document.hidden;
    if (!this.hidden) this.lastFrameT = performance.now();
  };

  private governor(dt: number): void {
    // adaptive quality: monitor fps over 2s windows, scale DPR gently
    this.fpsSamples.push(1 / Math.max(dt, 1e-4));
    this.fpsTimer += dt;
    if (this.fpsTimer >= 2 && this.fpsSamples.length > 10) {
      const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
      runtime.fps = Math.round(avg);
      this.fpsSamples.length = 0;
      this.fpsTimer = 0;
      if (this.qualityAuto) {
        if (avg < 34 && this.currentDprScale > 0.6) {
          this.currentDprScale = Math.max(0.6, this.currentDprScale - 0.12);
          this.renderer.setPixelRatio(this.baseDpr * this.currentDprScale);
          this.particles.setPixelRatio(this.baseDpr * this.currentDprScale);
        } else if (avg > 55 && this.currentDprScale < 1) {
          this.currentDprScale = Math.min(1, this.currentDprScale + 0.08);
          this.renderer.setPixelRatio(this.baseDpr * this.currentDprScale);
          this.particles.setPixelRatio(this.baseDpr * this.currentDprScale);
        }
      }
    }
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.hidden) return;

    const now = performance.now();
    const dt = Math.min((now - this.lastFrameT) / 1000, 0.05);
    this.lastFrameT = now;
    this.elapsedT += dt;
    const time = this.elapsedT;
    runtime.elapsed = this.elapsedSeconds;

    // SHIFT slows time (easter egg)
    const targetScale = interaction.shiftHeld ? 0.25 : 1;
    runtime.timeScale += (targetScale - runtime.timeScale) * (1 - Math.exp(-dt * 3));

    // anomaly decay
    if (this.anomalyTimer > 0) {
      this.anomalyTimer -= dt;
      runtime.anomaly = Math.min(1, this.anomalyTimer);
    } else {
      runtime.anomaly = Math.max(0, runtime.anomaly - dt);
    }

    interaction.update(dt);
    timeline.update(dt);
    this.governor(dt);

    const scaledTime = time * (0.4 + runtime.timeScale * 0.6);

    this.rig.update(dt);
    this.particles.update(dt, scaledTime, this.rig.camera);
    this.entity.update(dt, scaledTime);
    this.world.update(scaledTime, this.rig.camera.position);
    this.archive.update(dt, scaledTime, this.rig.camera);
    this.monolith.update(scaledTime);

    // gravity zone
    const gz = ZONES[4];
    const inGravity = runtime.progress >= gz.start && runtime.progress < gz.end;
    this.chamber.update(dt, this.rig.camera, zoneLocal(runtime.progress, gz), inGravity);

    // fog breathes with rms + collapse destabilization
    if (this.scene.fog instanceof THREE.FogExp2) {
      const collapse = THREE.MathUtils.smoothstep(runtime.progress, 0.74, 0.86);
      this.scene.fog.density = 0.011 + runtime.bands.rms * 0.004 + collapse * 0.008;
    }

    // audio listener follows camera
    this.rig.camera.getWorldDirection(this.camDir);
    audio.update(
      this.rig.camera.position.x,
      this.rig.camera.position.y,
      this.rig.camera.position.z,
      this.camDir.x,
      this.camDir.y,
      this.camDir.z,
    );

    // zone change events
    if (runtime.zone !== this.lastZone) {
      this.lastZone = runtime.zone;
      this.events.onZoneChange(runtime.zone);
    }

    // singularity trigger
    if (!this.singularityFired && runtime.progress > 0.94) {
      this.singularityFired = true;
      this.events.onSingularity();
    }

    this.renderer.render(this.scene, this.rig.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.particles.dispose();
    this.entity.dispose();
    this.world.dispose();
    this.archive.dispose();
    this.chamber.dispose();
    this.monolith.dispose();
    this.renderer.dispose();
  }
}
