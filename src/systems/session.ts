/**
 * SessionMemory — purely artistic local persistence.
 * Stores nothing personal: a visit counter, previous seeds, discovered events.
 */
const KEY = 'null.memory.v1';

export interface Memory {
  visits: number;
  seeds: string[];
  anomalyFound: boolean;
  completed: number;
}

function randomSeed(): string {
  const hex = () =>
    Math.floor(Math.random() * 0xffff)
      .toString(16)
      .toUpperCase()
      .padStart(4, '0');
  return `NULL-${hex()}-${hex()}`;
}

function load(): Memory {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const m = JSON.parse(raw) as Memory;
      if (typeof m.visits === 'number') return m;
    }
  } catch {
    /* private mode etc. */
  }
  return { visits: 0, seeds: [], anomalyFound: false, completed: 0 };
}

function save(m: Memory): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* non-fatal */
  }
}

export class SessionMemory {
  readonly seed: string;
  readonly visits: number;
  readonly previousSeed: string | null;
  private mem: Memory;

  constructor() {
    this.mem = load();
    this.mem.visits += 1;
    this.visits = this.mem.visits;
    this.previousSeed = this.mem.seeds.length > 0 ? this.mem.seeds[this.mem.seeds.length - 1] : null;
    this.seed = randomSeed();
    this.mem.seeds = [...this.mem.seeds.slice(-4), this.seed];
    save(this.mem);
  }

  get anomalyFound(): boolean {
    return this.mem.anomalyFound;
  }

  markAnomaly(): void {
    this.mem.anomalyFound = true;
    save(this.mem);
  }

  markCompleted(): void {
    this.mem.completed += 1;
    save(this.mem);
  }

  /** deterministic 0..1 stream from the session seed */
  rng(): () => number {
    let h = 2166136261 >>> 0;
    for (const c of this.seed) {
      h ^= c.charCodeAt(0);
      h = Math.imul(h, 16777619);
    }
    return () => {
      h ^= h << 13;
      h ^= h >>> 17;
      h ^= h << 5;
      h >>>= 0;
      return h / 4294967296;
    };
  }
}

export const session = new SessionMemory();
