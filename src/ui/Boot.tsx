import { useEffect, useRef, useState } from 'react';
import { useExperience } from '../stores/experience';
import { session } from '../systems/session';

/**
 * SCENE 00 — VOID. A single pulsing pixel, then SIGNAL DETECTED,
 * then the INITIALIZE choice. The progress bar reflects real preloading.
 */
export function Boot({ onInitialize }: { onInitialize: (withSound: boolean) => void }): React.JSX.Element {
  const phase = useExperience((s) => s.phase);
  const loadProgress = useExperience((s) => s.loadProgress);
  const caps = useExperience((s) => s.caps);
  const [stage, setStage] = useState<'black' | 'pixel' | 'signal' | 'menu'>('black');
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const reduced = caps.reducedMotion;
    const t1 = window.setTimeout(() => setStage('pixel'), reduced ? 100 : 900);
    const t2 = window.setTimeout(() => setStage('signal'), reduced ? 300 : 2600);
    const t3 = window.setTimeout(() => setStage('menu'), reduced ? 500 : 3900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [caps.reducedMotion]);

  useEffect(() => {
    if (barRef.current) {
      barRef.current.style.transform = `scaleX(${loadProgress})`;
    }
  }, [loadProgress]);

  const leaving = phase !== 'void' && phase !== 'boot';
  const ready = loadProgress >= 1;

  return (
    <div className={`boot ${leaving ? 'leaving' : ''}`} role="dialog" aria-label="NULL initialization">
      <div className={`boot-pixel ${stage !== 'black' ? 'on' : ''}`} aria-hidden="true" />

      <div className={`boot-inner ${stage === 'menu' ? 'on' : ''}`}>
        <div className="boot-signal" aria-live="polite">
          {stage !== 'black' && stage !== 'pixel' ? (
            <>
              <span className="dot" />
              SIGNAL DETECTED
            </>
          ) : (
            '\u00a0'
          )}
        </div>

        <h1 className="boot-title">NULL</h1>
        <div className="boot-sub">THE LAST WEBSITE // FRAGMENT RECOVERY INTERFACE</div>

        <div className="boot-progress" aria-hidden={ready}>
          <i ref={barRef} style={{ transform: 'scaleX(0)' }} />
        </div>

        <div className="boot-actions">
          <button className="boot-btn" onClick={() => onInitialize(false)} disabled={!ready}>
            {ready ? 'INITIALIZE' : 'RECOVERING…'}
          </button>
          <button className="boot-btn" onClick={() => onInitialize(true)} disabled={!ready}>
            {ready ? 'INITIALIZE WITH SOUND' : `${Math.round(loadProgress * 100)}%`}
          </button>
        </div>
      </div>

      <div className="boot-meta">
        <span>SEED {session.seed}</span>
        <span>
          {session.visits > 1 ? `VISIT ${String(session.visits).padStart(3, '0')} — YOU CAME BACK.` : 'FIRST CONTACT'}
        </span>
        <span>
          GPU {caps.webgpu ? 'WEBGPU+GL2' : caps.webgl2 ? 'WEBGL2' : 'NONE'} // {caps.tier}
        </span>
      </div>
    </div>
  );
}
