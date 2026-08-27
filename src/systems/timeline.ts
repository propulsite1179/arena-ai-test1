import { runtime } from './runtime';

/**
 * TimelineManager — the whole experience is one continuous timeline.
 * Scroll is not page movement: wheel / touch / keys advance a damped
 * 0..1 progress value that drives the camera path, particles and captions.
 */

export interface Zone {
  id: number;
  name: string;
  start: number;
  end: number;
}

export const ZONES: Zone[] = [
  { id: 0, name: 'AWAKENING', start: 0.0, end: 0.1 },
  { id: 1, name: 'DESCENT', start: 0.1, end: 0.2 },
  { id: 2, name: 'INNER WORLD', start: 0.2, end: 0.34 },
  { id: 3, name: 'MEMORY ARCHIVE', start: 0.34, end: 0.5 },
  { id: 4, name: 'GRAVITY FAILURE', start: 0.5, end: 0.63 },
  { id: 5, name: 'SIGNAL', start: 0.63, end: 0.74 },
  { id: 6, name: 'COLLAPSE', start: 0.74, end: 0.86 },
  { id: 7, name: 'SINGULARITY', start: 0.86, end: 0.965 },
  { id: 8, name: 'AFTER', start: 0.965, end: 1.0 },
];

export function zoneAt(progress: number): Zone {
  for (let i = ZONES.length - 1; i >= 0; i--) {
    if (progress >= ZONES[i].start) return ZONES[i];
  }
  return ZONES[0];
}

/** 0..1 local progress inside a zone */
export function zoneLocal(progress: number, zone: Zone): number {
  return Math.min(1, Math.max(0, (progress - zone.start) / (zone.end - zone.start)));
}

export interface Caption {
  at: number; // center progress
  span: number; // half width of visibility window
  macro?: string;
  micro?: string;
  align?: 'center' | 'left' | 'right';
  glitch?: boolean;
}

export function buildCaptions(visits: number, seed: string): Caption[] {
  const caps: Caption[] = [
    {
      at: 0.035,
      span: 0.035,
      macro: 'I AM\nWHAT\nREMAINS.',
      micro: `ENTITY NULL // FRAGMENT 001\nSEED ${seed}`,
    },
    {
      at: 0.125,
      span: 0.03,
      macro: 'YOU ARE NOT\nSCROLLING.',
      micro: 'YOU ARE MOVING.',
    },
    {
      at: 0.175,
      span: 0.022,
      micro: 'CROSSING MEMBRANE\nDEPTH INCREASING',
    },
    {
      at: 0.24,
      span: 0.028,
      macro: 'WE\nWERE\nHERE.',
      micro: 'OBJ_00024 // MEMORY DISTRICT\nSCALE UNKNOWN',
      align: 'left',
    },
    {
      at: 0.305,
      span: 0.022,
      micro: 'THIS PLACE DID NOT EXIST\n4 MINUTES AGO.',
    },
    {
      at: 0.375,
      span: 0.025,
      macro: 'ARCHIVE.',
      micro: '2,847,113 FRAGMENTS RECOVERED\nMOST OF THEM ARE SILENT',
      align: 'right',
    },
    {
      at: 0.468,
      span: 0.02,
      micro: 'I REMEMBER WHAT YOU TOUCHED.',
    },
    {
      at: 0.523,
      span: 0.022,
      micro: 'SUBSYSTEM WARNING\nGRAVITY DRIFT DETECTED',
    },
    {
      at: 0.685,
      span: 0.028,
      macro: 'SIGNAL.',
      micro: 'SOMETHING IS STILL\nBROADCASTING',
    },
    {
      at: 0.78,
      span: 0.024,
      macro: 'RECONSTRUCTION',
      micro: 'INTEGRITY 61%',
      glitch: true,
    },
    {
      at: 0.845,
      span: 0.02,
      micro: 'DO NOT CLOSE THE TAB.',
      glitch: true,
    },
    {
      at: 0.895,
      span: 0.022,
      macro: 'EVERYTHING\nRETURNS.',
      micro: 'CONVERGENCE IN PROGRESS',
    },
  ];

  if (visits > 1) {
    caps.splice(1, 0, {
      at: 0.082,
      span: 0.018,
      macro: 'YOU CAME\nBACK.',
      micro: `VISIT ${String(visits).padStart(3, '0')} // I KEPT YOUR SEED`,
    });
  }

  return caps;
}

type Unsub = () => void;

export class Timeline {
  private velocity = 0;
  private unsubs: Unsub[] = [];
  private touchY = 0;
  private touchActive = false;
  private locked = true;
  reducedMotion = false;

  /** progress cannot be advanced before INITIALIZE */
  unlock(): void {
    this.locked = false;
  }

  start(): void {
    const wheel = (e: WheelEvent): void => {
      if (this.locked) return;
      const d = Math.max(-140, Math.min(140, e.deltaY));
      this.velocity += d * 0.0000135;
    };
    const touchStart = (e: TouchEvent): void => {
      this.touchY = e.touches[0].clientY;
      this.touchActive = true;
    };
    const touchMove = (e: TouchEvent): void => {
      if (this.locked || !this.touchActive) return;
      const y = e.touches[0].clientY;
      const d = this.touchY - y;
      this.touchY = y;
      this.velocity += d * 0.000045;
    };
    const touchEnd = (): void => {
      this.touchActive = false;
    };
    const key = (e: KeyboardEvent): void => {
      if (this.locked) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        this.velocity += 0.0011;
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        this.velocity -= 0.0011;
      }
    };

    window.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('touchstart', touchStart, { passive: true });
    window.addEventListener('touchmove', touchMove, { passive: true });
    window.addEventListener('touchend', touchEnd, { passive: true });
    window.addEventListener('keydown', key);
    this.unsubs = [
      () => window.removeEventListener('wheel', wheel),
      () => window.removeEventListener('touchstart', touchStart),
      () => window.removeEventListener('touchmove', touchMove),
      () => window.removeEventListener('touchend', touchEnd),
      () => window.removeEventListener('keydown', key),
    ];
  }

  dispose(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
  }

  /** jump the timeline (skip intro etc.) */
  seek(p: number): void {
    runtime.targetProgress = Math.min(1, Math.max(0, p));
    this.velocity = 0;
  }

  update(dt: number): void {
    // integrate velocity into target, with friction
    runtime.targetProgress = Math.min(1, Math.max(0, runtime.targetProgress + this.velocity));
    this.velocity *= Math.exp(-dt * 3.4);

    // damp displayed progress toward target — heavier damping for cinema feel
    const k = this.reducedMotion ? 12 : 3.2;
    const a = 1 - Math.exp(-dt * k);
    runtime.progress += (runtime.targetProgress - runtime.progress) * a;
    if (Math.abs(runtime.targetProgress - runtime.progress) < 0.00001) {
      runtime.progress = runtime.targetProgress;
    }
    runtime.zone = zoneAt(runtime.progress).id;
  }
}

export const timeline = new Timeline();

// dev-only hook for the visual inspection harness
if (import.meta.env.DEV) {
  (window as unknown as { __NULL_SEEK?: (p: number) => void }).__NULL_SEEK = (p: number) => {
    runtime.progress = p;
    timeline.seek(p);
  };
}
