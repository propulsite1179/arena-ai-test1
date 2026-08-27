/**
 * InteractionManager — pointer physics shared with the GL loop.
 * Tracks position, normalized coordinates, velocity, acceleration,
 * press/hold state and a release impulse. Also accumulates the artistic
 * metrics used by the final artifact.
 */
export interface Pointer {
  x: number;
  y: number;
  nx: number; // -1..1
  ny: number; // -1..1
  vx: number;
  vy: number;
  speed: number;
  accel: number;
  down: boolean;
  holdTime: number;
  /** 1 for a few frames after release, decays */
  impulse: number;
  /** true if the pointer moved this session */
  active: boolean;
}

export interface InteractionMetrics {
  clicks: number;
  distance: number;
  holds: number;
  peakSpeed: number;
  keys: number;
}

class InteractionManager {
  readonly pointer: Pointer = {
    x: 0,
    y: 0,
    nx: 0,
    ny: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    accel: 0,
    down: false,
    holdTime: 0,
    impulse: 0,
    active: false,
  };

  readonly metrics: InteractionMetrics = {
    clicks: 0,
    distance: 0,
    holds: 0,
    peakSpeed: 0,
    keys: 0,
  };

  shiftHeld = false;

  private lastX = 0;
  private lastY = 0;
  private lastT = 0;
  private lastSpeed = 0;
  private typed = '';
  private listeners = new Map<string, Set<() => void>>();
  private disposed = false;

  start(): void {
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerdown', this.onDown, { passive: true });
    window.addEventListener('pointerup', this.onUp, { passive: true });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.pointer.x = window.innerWidth / 2;
    this.pointer.y = window.innerHeight / 2;
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  on(event: 'null-typed' | 'click', cb: () => void): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
    return () => this.listeners.get(event)?.delete(cb);
  }

  private emit(event: string): void {
    this.listeners.get(event)?.forEach((cb) => cb());
  }

  /** called once per frame from the render loop */
  update(dt: number): void {
    const p = this.pointer;
    if (p.down) {
      p.holdTime += dt;
      if (p.holdTime > 0.6 && p.holdTime - dt <= 0.6) this.metrics.holds += 1;
    }
    p.impulse = Math.max(0, p.impulse - dt * 2.2);
    // decay velocity when pointer is idle
    p.vx *= Math.exp(-dt * 6);
    p.vy *= Math.exp(-dt * 6);
    p.speed = Math.hypot(p.vx, p.vy);
    p.accel = (p.speed - this.lastSpeed) / Math.max(dt, 1e-4);
    this.lastSpeed = p.speed;
  }

  private onMove = (e: PointerEvent): void => {
    if (this.disposed) return;
    const p = this.pointer;
    const now = performance.now();
    const dt = Math.max((now - this.lastT) / 1000, 1e-3);
    if (p.active) {
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      p.vx = p.vx * 0.7 + (dx / dt) * 0.3;
      p.vy = p.vy * 0.7 + (dy / dt) * 0.3;
      this.metrics.distance += Math.hypot(dx, dy);
    }
    p.x = e.clientX;
    p.y = e.clientY;
    p.nx = (e.clientX / window.innerWidth) * 2 - 1;
    p.ny = -((e.clientY / window.innerHeight) * 2 - 1);
    p.active = true;
    p.speed = Math.hypot(p.vx, p.vy);
    if (p.speed > this.metrics.peakSpeed) this.metrics.peakSpeed = p.speed;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.lastT = now;
  };

  private onDown = (): void => {
    this.pointer.down = true;
    this.pointer.holdTime = 0;
    this.metrics.clicks += 1;
    this.emit('click');
  };

  private onUp = (): void => {
    if (this.pointer.down) {
      this.pointer.impulse = Math.min(1, 0.35 + this.pointer.holdTime * 0.9);
    }
    this.pointer.down = false;
    this.pointer.holdTime = 0;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') this.shiftHeld = true;
    if (/^[a-z]$/i.test(e.key)) {
      this.metrics.keys += 1;
      this.typed = (this.typed + e.key.toUpperCase()).slice(-4);
      if (this.typed === 'NULL') {
        this.typed = '';
        this.emit('null-typed');
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') this.shiftHeld = false;
  };

  private onBlur = (): void => {
    this.pointer.down = false;
    this.shiftHeld = false;
  };
}

export const interaction = new InteractionManager();
