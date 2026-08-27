import { useEffect, useRef } from 'react';
import { useExperience } from '../stores/experience';
import { runtime } from '../systems/runtime';
import { ZONES } from '../systems/timeline';

/**
 * System HUD — minimal telemetry, all values real. Numbers update via
 * direct DOM writes from a low-frequency ticker, never React re-renders.
 */
export function Hud(): React.JSX.Element {
  const phase = useExperience((s) => s.phase);
  const zone = useExperience((s) => s.zone);
  const soundOn = useExperience((s) => s.soundOn);
  const toggleSound = useExperience((s) => s.toggleSound);
  const toggleSystem = useExperience((s) => s.toggleSystem);

  const timeRef = useRef<HTMLSpanElement>(null);
  const depthRef = useRef<HTMLSpanElement>(null);
  const gravRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (phase !== 'experience') return;
    const id = window.setInterval(() => {
      if (timeRef.current) {
        const s = Math.floor(runtime.elapsed);
        const mm = String(Math.floor(s / 60)).padStart(2, '0');
        const ss = String(s % 60).padStart(2, '0');
        timeRef.current.textContent = `TIME ${mm}:${ss}`;
      }
      if (depthRef.current) {
        depthRef.current.textContent = `DEPTH +${runtime.depth.toFixed(2)}`;
      }
      if (gravRef.current) {
        const inGravityZone = runtime.zone === 4;
        gravRef.current.textContent = inGravityZone
          ? `GRAVITY ${runtime.gravityY.toFixed(2)}`
          : `FPS ${runtime.fps}`;
        gravRef.current.style.color =
          inGravityZone && runtime.gravityY < 0.5 ? 'var(--signal)' : '';
      }
      if (barRef.current) {
        barRef.current.style.transform = `scaleY(${runtime.progress})`;
      }
    }, 120);
    return () => clearInterval(id);
  }, [phase]);

  const on = phase === 'experience';
  const zoneName = ZONES[zone]?.name ?? '';

  return (
    <div className={`layer hud ${on ? 'on' : ''}`} aria-hidden={!on}>
      <div className="hud-corner hud-tl">
        <span className="hud-null">NULL</span>
        <span className="hud-zone">
          <b>{String(zone + 1).padStart(3, '0')}</b>/009 {zoneName}
        </span>
      </div>

      <div className="hud-corner hud-tr">
        <button className="hud-btn" onClick={toggleSound} aria-label={soundOn ? 'Mute sound' : 'Enable sound'}>
          SOUND {soundOn ? 'ON' : 'OFF'} {soundOn ? '●' : '○'}
        </button>
        <button className="hud-btn" onClick={toggleSystem} aria-label="Open system menu">
          ESC — SYSTEM
        </button>
      </div>

      <div className="hud-corner hud-bl">
        <span ref={timeRef}>TIME 00:00</span>
        <span ref={depthRef}>DEPTH +0.00</span>
      </div>

      <div className="hud-corner hud-br">
        <span ref={gravRef}>FPS 60</span>
        <span className="hud-zone">MEMORY FRAGMENT</span>
      </div>

      <div className="hud-progress" aria-hidden="true">
        <i ref={barRef} style={{ transform: 'scaleY(0)' }} />
      </div>

      {on && zone === 0 && (
        <div className="hud-hint">SCROLL TO MOVE — YOU ARE NOT SCROLLING. YOU ARE MOVING.</div>
      )}
    </div>
  );
}
