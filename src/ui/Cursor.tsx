import { useEffect, useRef } from 'react';
import { interaction } from '../systems/interaction';
import { useExperience } from '../stores/experience';

/**
 * Custom cursor — a small bone square that rotates on hover targets and
 * compresses on press. Difference blend keeps it readable over anything.
 * Hidden on touch devices and when reduced motion prefers a native cursor.
 */
export function Cursor(): React.JSX.Element {
  const caps = useExperience((s) => s.caps);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (caps.touch) {
      document.body.classList.add('native-cursor');
      return;
    }
    const el = rootRef.current;
    if (!el) return;
    let raf = 0;
    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let visible = false;

    const tick = (): void => {
      raf = requestAnimationFrame(tick);
      const p = interaction.pointer;
      // slight lag for elegance
      x += (p.x - x) * 0.35;
      y += (p.y - y) * 0.35;
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.classList.toggle('is-down', p.down);
      if (p.active && !visible) {
        visible = true;
        el.classList.remove('is-hidden');
      }
      const target = document.elementFromPoint(p.x, p.y);
      const hoverable = !!target?.closest('button, a, [data-hover]');
      el.classList.toggle('is-hover', hoverable);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [caps.touch]);

  if (caps.touch) return <></>;

  return (
    <div ref={rootRef} className="cursor is-hidden" aria-hidden="true">
      <div className="cursor-ring" />
      <div className="cursor-core" />
    </div>
  );
}
