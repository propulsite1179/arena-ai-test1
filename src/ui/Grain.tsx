import { useEffect, useRef } from 'react';

/**
 * Film grain — a tiny generated noise tile shifted by CSS steps().
 * Costs one 128px canvas, breaks digital flatness everywhere.
 */
export function Grain(): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const img = g.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    ref.current?.style.setProperty('--grain-url', `url(${c.toDataURL('image/png')})`);
  }, []);

  return <div ref={ref} className="grain" aria-hidden="true" />;
}
