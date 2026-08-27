import { useEffect, useMemo, useRef } from 'react';
import { useExperience } from '../stores/experience';
import { runtime } from '../systems/runtime';
import { buildCaptions } from '../systems/timeline';
import { session } from '../systems/session';

/**
 * Caption stage — macro typography that lives on the timeline.
 * Each caption fades/translates through its progress window; the COLLAPSE
 * captions get characters progressively replaced by underscores (real
 * degradation tied to progress, not a canned animation).
 */

function degrade(text: string, amount: number, rand: (i: number) => number): string {
  if (amount <= 0) return text;
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (/[A-Z]/.test(c) && rand(i) < amount) out += '_';
    else out += c;
  }
  return out;
}

export function Captions(): React.JSX.Element {
  const phase = useExperience((s) => s.phase);
  const captions = useMemo(() => buildCaptions(session.visits, session.seed), []);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const macroRefs = useRef<(HTMLDivElement | null)[]>([]);
  const microRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (phase !== 'experience') return;
    let raf = 0;
    const seedRand = (ci: number, i: number): number => {
      const x = Math.sin(ci * 971 + i * 331) * 43758.5453;
      return x - Math.floor(x);
    };
    const tick = (): void => {
      raf = requestAnimationFrame(tick);
      const p = runtime.progress;
      for (let i = 0; i < captions.length; i++) {
        const el = refs.current[i];
        if (!el) continue;
        const c = captions[i];
        const d = Math.abs(p - c.at);
        if (d > c.span * 1.6) {
          if (el.style.opacity !== '0') {
            el.style.opacity = '0';
            el.style.visibility = 'hidden';
          }
          continue;
        }
        const local = 1 - d / (c.span * 1.6); // 0..1
        const eased = local * local * (3 - 2 * local);
        el.style.visibility = 'visible';
        el.style.opacity = String(eased);
        const dir = p > c.at ? -1 : 1;
        const drift = (1 - eased) * 40 * dir;
        el.style.transform = `translateY(${drift}px)`;
        el.style.filter = eased < 0.65 ? `blur(${(1 - eased) * 6}px)` : 'none';

        // live degradation for glitch captions
        if (c.glitch) {
          const amount = Math.min(0.85, Math.max(0, (p - 0.74) * 6));
          const m = macroRefs.current[i];
          if (m && c.macro) m.textContent = degrade(c.macro, amount, (k) => seedRand(i, k + Math.floor(runtime.elapsed * 3)));
          const mi = microRefs.current[i];
          if (mi && c.micro) mi.textContent = degrade(c.micro, amount * 0.7, (k) => seedRand(i + 7, k + Math.floor(runtime.elapsed * 2)));
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, captions]);

  if (phase !== 'experience') return <></>;

  return (
    <div className="layer caption-stage" aria-hidden="true">
      {captions.map((c, i) => (
        <div
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className="caption"
          style={{
            opacity: 0,
            visibility: 'hidden',
            textAlign: c.align ?? 'center',
            ...(c.align === 'left' ? { left: 'clamp(24px, 8vw, 140px)', right: 'auto' } : {}),
            ...(c.align === 'right' ? { right: 'clamp(24px, 8vw, 140px)', left: 'auto' } : {}),
          }}
        >
          {c.macro && (
            <div
              className="macro"
              ref={(el) => {
                macroRefs.current[i] = el;
              }}
              style={{
                fontSize: `clamp(34px, min(11vw, ${(
                  150 / Math.max(...c.macro.split('\n').map((l) => l.length))
                ).toFixed(1)}vw), 190px)`,
              }}
            >
              {c.macro}
            </div>
          )}
          {c.micro && (
            <div
              className="micro"
              ref={(el) => {
                microRefs.current[i] = el;
              }}
            >
              {c.micro}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
