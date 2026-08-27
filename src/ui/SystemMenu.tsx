import { useEffect, useState } from 'react';
import { useExperience } from '../stores/experience';
import { audio } from '../audio/AudioEngine';
import { timeline } from '../systems/timeline';
import { runtime } from '../systems/runtime';
import type { QualityTier } from '../systems/capabilities';

const QUALITIES: (QualityTier | 'AUTO')[] = ['AUTO', 'ULTRA', 'HIGH', 'BALANCED', 'MOBILE', 'SAFE'];

export function SystemMenu(): React.JSX.Element {
  const open = useExperience((s) => s.systemOpen);
  const toggle = useExperience((s) => s.toggleSystem);
  const soundOn = useExperience((s) => s.soundOn);
  const toggleSound = useExperience((s) => s.toggleSound);
  const quality = useExperience((s) => s.quality);
  const qualityAuto = useExperience((s) => s.qualityAuto);
  const setQuality = useExperience((s) => s.setQuality);
  const reducedMotion = useExperience((s) => s.reducedMotion);
  const toggleReducedMotion = useExperience((s) => s.toggleReducedMotion);
  const caps = useExperience((s) => s.caps);
  const phase = useExperience((s) => s.phase);
  const [micOn, setMicOn] = useState(false);
  const [about, setAbout] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && phase === 'experience') toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, phase]);

  const cycleQuality = (): void => {
    const current = qualityAuto ? 'AUTO' : quality;
    const idx = QUALITIES.indexOf(current);
    const next = QUALITIES[(idx + 1) % QUALITIES.length];
    if (next === 'AUTO') setQuality(caps.tier, true);
    else setQuality(next, false);
  };

  const toggleMic = async (): Promise<void> => {
    if (micOn) {
      audio.disableMicrophone();
      setMicOn(false);
    } else {
      const ok = await audio.enableMicrophone();
      setMicOn(ok);
    }
  };

  const restart = (): void => {
    timeline.seek(0);
    runtime.progress = 0;
    toggle();
  };

  const skip = (): void => {
    timeline.seek(0.2);
    toggle();
  };

  return (
    <div className={`system ${open ? 'on' : ''}`} role="dialog" aria-modal="true" aria-label="System menu" aria-hidden={!open}>
      <div className="system-panel">
        <div className="system-title">SYSTEM</div>
        <div className="system-sub">NULL RUNTIME CONFIGURATION</div>

        <div className="system-row">
          <span>SOUND</span>
          <button onClick={toggleSound}>{soundOn ? 'ON' : 'OFF'}</button>
        </div>
        <div className="system-row">
          <span>MOTION</span>
          <button onClick={toggleReducedMotion}>{reducedMotion ? 'REDUCED' : 'FULL'}</button>
        </div>
        <div className="system-row">
          <span>QUALITY</span>
          <button onClick={cycleQuality}>{qualityAuto ? `AUTO (${quality})` : quality}</button>
        </div>
        <div className="system-row">
          <span>EXPERIMENTAL — MICROPHONE</span>
          <button onClick={() => void toggleMic()}>{micOn ? 'LISTENING (LOCAL ONLY)' : 'OFF'}</button>
        </div>
        <div className="system-row">
          <span>SKIP INTRO</span>
          <button onClick={skip}>ENTER THE WORLD</button>
        </div>
        <div className="system-row">
          <span>RESTART</span>
          <button onClick={restart}>FROM THE VOID</button>
        </div>
        <div className="system-row">
          <span>ABOUT</span>
          <button onClick={() => setAbout(!about)}>{about ? 'HIDE' : 'EXPERIENCE'}</button>
        </div>

        {about && (
          <div className="system-about">
            NULL is the last active fragment of a network that no longer exists. It rebuilds itself
            from your movements. Everything you see is generated in your browser — the particles,
            the architecture, the sound, the physics. Nothing is recorded. Nothing leaves this tab.
            The microphone mode, if enabled, is analysed locally and never stored or transmitted.
          </div>
        )}

        <button className="system-close" onClick={toggle}>
          RETURN TO NULL
        </button>
      </div>
    </div>
  );
}
