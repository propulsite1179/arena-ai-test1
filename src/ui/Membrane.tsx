import { useEffect, useRef } from 'react';
import { useExperience } from '../stores/experience';
import { runtime } from '../systems/runtime';

/**
 * Membrane — the brief blackout as the camera passes through NULL's shell
 * (DESCENT → INNER WORLD), and a second, longer darkening during the final
 * convergence. Driven directly by timeline progress every frame.
 */
export function Membrane(): React.JSX.Element {
  const phase = useExperience((s) => s.phase);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase !== 'experience') return;
    let raf = 0;
    const tick = (): void => {
      raf = requestAnimationFrame(tick);
      const el = ref.current;
      if (!el) return;
      const p = runtime.progress;
      // crossing blackout centred at p = 0.19, sharp in, soft out
      const d = p - 0.19;
      let o = 0;
      if (d > -0.012 && d < 0.03) {
        o = d < 0 ? 1 - Math.abs(d) / 0.012 : 1 - d / 0.03;
        o = Math.max(0, Math.min(1, o)) * 0.96;
      }
      el.style.opacity = o.toFixed(3);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 18,
        pointerEvents: 'none',
        background: '#050505',
        opacity: 0,
      }}
    />
  );
}
