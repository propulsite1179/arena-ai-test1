import { useEffect, useRef } from 'react';
import { useExperience, type ArtifactMetrics } from '../stores/experience';
import { session } from '../systems/session';
import { timeline } from '../systems/timeline';
import { runtime } from '../systems/runtime';

/**
 * SCENE 09 — ARTIFACT. A generative poster computed from real session
 * metrics (duration, curiosity, entropy, velocity, seed) and rendered
 * to canvas at 2x for export. Exportable as PNG.
 */

function drawArtifact(canvas: HTMLCanvasElement, m: ArtifactMetrics): void {
  const W = 840;
  const H = 1188; // A-series ratio
  canvas.width = W * 2;
  canvas.height = H * 2;
  const g = canvas.getContext('2d')!;
  g.scale(2, 2);

  // void field
  g.fillStyle = '#050505';
  g.fillRect(0, 0, W, H);

  const rand = session.rng();

  // ---- generative field: particle traces driven by metrics ----------------
  // visual floors keep the poster rich even for quiet sessions; the printed
  // numbers below remain the honest values.
  const vEntropy = 0.25 + m.entropy * 0.75;
  const vCuriosity = 0.3 + m.curiosity * 0.7;
  const vVelocity = 0.2 + m.velocity * 0.8;

  const traces = 140 + Math.floor(vEntropy * 220);
  g.strokeStyle = 'rgba(238,237,231,0.5)';
  for (let i = 0; i < traces; i++) {
    const cx = W / 2;
    const cy = H * 0.42;
    const a0 = rand() * Math.PI * 2;
    const r0 = 26 + Math.pow(rand(), 1.4) * (140 + vCuriosity * 210);
    const arc = (0.3 + vVelocity * 2.4 + rand() * 1.1) * (rand() > 0.5 ? 1 : -1);
    const steps = 48;
    g.beginPath();
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const a = a0 + arc * t;
      const wobble = Math.sin(t * Math.PI * (2 + vEntropy * 7) + i) * (4 + vEntropy * 22);
      const r = r0 + t * (vCuriosity - 0.5) * 110 + wobble;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r * 0.92;
      if (s === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.globalAlpha = 0.06 + rand() * 0.3;
    g.lineWidth = rand() > 0.9 ? 1.4 : 0.55;
    g.stroke();
  }
  g.globalAlpha = 1;

  // orbital rings — one per zone visited
  g.strokeStyle = 'rgba(238,237,231,0.5)';
  for (let z = 0; z < m.zonesVisited; z++) {
    const r = 48 + z * (26 + vCuriosity * 10);
    g.beginPath();
    const gap = rand() * Math.PI * 2;
    const span = Math.PI * (0.5 + rand() * 1.4);
    g.ellipse(W / 2, H * 0.42, r, r * 0.92, 0, gap, gap + span);
    g.globalAlpha = 0.12 + (z / 9) * 0.2;
    g.lineWidth = z === m.zonesVisited - 1 ? 1.4 : 0.6;
    g.stroke();
  }
  g.globalAlpha = 1;

  // convergence core
  const coreR = 12 + m.curiosity * 26;
  const grad = g.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, coreR * 4);
  grad.addColorStop(0, 'rgba(238,237,231,0.95)');
  grad.addColorStop(0.25, 'rgba(238,237,231,0.35)');
  grad.addColorStop(1, 'rgba(238,237,231,0)');
  g.fillStyle = grad;
  g.fillRect(W / 2 - coreR * 4, H * 0.42 - coreR * 4, coreR * 8, coreR * 8);

  // anomaly tick if the visitor found it
  if (session.anomalyFound) {
    g.fillStyle = '#ff4d00';
    g.fillRect(W / 2 - 2, H * 0.42 - 2, 4, 4);
  }

  // scattered data points
  const dots = Math.floor(40 + m.interactions * 2);
  g.fillStyle = 'rgba(238,237,231,0.6)';
  for (let i = 0; i < Math.min(dots, 240); i++) {
    const x = rand() * W;
    const y = rand() * H * 0.72;
    const s = rand() > 0.94 ? 2 : 1;
    g.globalAlpha = 0.1 + rand() * 0.5;
    g.fillRect(x, y, s, s);
  }
  g.globalAlpha = 1;

  // ---- typography -----------------------------------------------------------
  g.fillStyle = '#eeede7';
  g.font = '800 92px "Archivo Variable", Archivo, sans-serif';
  g.fillText('NULL', 60, H - 300);

  g.font = '400 13px "IBM Plex Mono", monospace';
  g.fillStyle = 'rgba(238,237,231,0.55)';
  const visitor = String(1000 + Math.floor(session.rng()() * 8999));
  g.fillText(`VISITOR 00${visitor}`, 62, H - 262);

  const mm = String(Math.floor(m.duration / 60)).padStart(2, '0');
  const ss = String(Math.floor(m.duration % 60)).padStart(2, '0');

  const rows: [string, string][] = [
    ['DURATION', `${mm}:${ss}`],
    ['ENTROPY', m.entropy.toFixed(3)],
    ['CURIOSITY', m.curiosity.toFixed(3)],
    ['VELOCITY', m.velocity.toFixed(3)],
    ['INTERACTIONS', String(m.interactions)],
    ['ZONES', `${m.zonesVisited}/9`],
    ['SEED', session.seed.replace('NULL-', '')],
  ];

  g.font = '400 12px "IBM Plex Mono", monospace';
  let y = H - 210;
  for (const [k, v] of rows) {
    g.fillStyle = 'rgba(238,237,231,0.4)';
    g.fillText(k, 62, y);
    g.fillStyle = '#eeede7';
    g.fillText(v, 260, y);
    y += 24;
  }

  // frame
  g.strokeStyle = 'rgba(238,237,231,0.18)';
  g.lineWidth = 1;
  g.strokeRect(30, 30, W - 60, H - 60);

  g.fillStyle = 'rgba(238,237,231,0.3)';
  g.font = '400 10px "IBM Plex Mono", monospace';
  g.fillText('NULL HAS REMEMBERED YOU.', 62, H - 46);
  const label = 'THE LAST WEBSITE';
  const tw = g.measureText(label).width;
  g.fillText(label, W - 62 - tw, H - 46);
}

export function Artifact(): React.JSX.Element {
  const phase = useExperience((s) => s.phase);
  const metrics = useExperience((s) => s.metrics);
  const setPhase = useExperience((s) => s.setPhase);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (phase === 'artifact' && metrics && canvasRef.current) {
      drawArtifact(canvasRef.current, metrics);
      session.markCompleted();
    }
  }, [phase, metrics]);

  const save = (): void => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${session.seed}-ARTIFACT.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  const enterAgain = (): void => {
    timeline.seek(0);
    runtime.progress = 0;
    runtime.targetProgress = 0;
    setPhase('experience');
  };

  const on = phase === 'artifact';

  return (
    <div className={`artifact ${on ? 'on' : ''}`} aria-hidden={!on}>
      <div className="artifact-inner">
        <div className="boot-signal">
          <span className="dot" />
          SESSION ARTIFACT GENERATED
        </div>
        <canvas ref={canvasRef} className="artifact-canvas" aria-label="Your generative session artifact" />
        <div className="artifact-actions">
          <button className="boot-btn" onClick={save}>
            SAVE ARTIFACT
          </button>
          <button className="boot-btn" onClick={enterAgain}>
            ENTER AGAIN
          </button>
          <button className="boot-btn" onClick={() => window.location.reload()}>
            RESTART
          </button>
        </div>
      </div>
    </div>
  );
}
