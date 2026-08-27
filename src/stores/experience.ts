import { create } from 'zustand';
import { detectCapabilities, type Capabilities, type QualityTier } from '../systems/capabilities';

export type Phase = 'void' | 'boot' | 'experience' | 'artifact';

export interface ArtifactMetrics {
  duration: number;
  curiosity: number;
  entropy: number;
  velocity: number;
  interactions: number;
  zonesVisited: number;
}

interface ExperienceState {
  phase: Phase;
  caps: Capabilities;
  quality: QualityTier;
  qualityAuto: boolean;
  soundOn: boolean;
  reducedMotion: boolean;
  systemOpen: boolean;
  zone: number;
  loadProgress: number;
  metrics: ArtifactMetrics | null;
  returning: boolean;

  setPhase: (p: Phase) => void;
  setZone: (z: number) => void;
  setLoadProgress: (v: number) => void;
  toggleSound: () => void;
  setSound: (on: boolean) => void;
  toggleSystem: () => void;
  setQuality: (q: QualityTier, auto: boolean) => void;
  toggleReducedMotion: () => void;
  setMetrics: (m: ArtifactMetrics) => void;
}

const caps = detectCapabilities();

export const useExperience = create<ExperienceState>((set) => ({
  phase: 'void',
  caps,
  quality: caps.tier,
  qualityAuto: true,
  soundOn: false,
  reducedMotion: caps.reducedMotion,
  systemOpen: false,
  zone: 0,
  loadProgress: 0,
  metrics: null,
  returning: false,

  setPhase: (phase) => set({ phase }),
  setZone: (zone) => set({ zone }),
  setLoadProgress: (loadProgress) => set({ loadProgress }),
  toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
  setSound: (soundOn) => set({ soundOn }),
  toggleSystem: () => set((s) => ({ systemOpen: !s.systemOpen })),
  setQuality: (quality, qualityAuto) => set({ quality, qualityAuto }),
  toggleReducedMotion: () => set((s) => ({ reducedMotion: !s.reducedMotion })),
  setMetrics: (metrics) => set({ metrics }),
}));
