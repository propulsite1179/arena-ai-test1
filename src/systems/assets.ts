import * as THREE from 'three';

/**
 * AssetManager — centralised loading with REAL progress reporting.
 * The boot progress bar is wired to these promises; nothing is faked.
 */

export interface LoadedAssets {
  memoryTextures: THREE.Texture[];
  portalTexture: THREE.Texture;
}

const MEMORY_SOURCES = [
  '/media/mem-01.jpg',
  '/media/mem-02.jpg',
  '/media/mem-03.jpg',
  '/media/mem-04.jpg',
  '/media/mem-05.jpg',
];

const PORTAL_SOURCE = '/media/portal.jpg';

function loadTexture(loader: THREE.TextureLoader, url: string): Promise<THREE.Texture | null> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        resolve(tex);
      },
      undefined,
      () => resolve(null),
    );
  });
}

/** procedural fallback plate if a file is missing — never a 404 hole */
function proceduralTexture(seed: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0a0a0a';
  g.fillRect(0, 0, 512, 512);
  const rand = (() => {
    let s = seed * 9301 + 49297;
    return () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  })();
  // architectural bands of bone light
  for (let i = 0; i < 26; i++) {
    const y = rand() * 512;
    const h = 1 + rand() * (rand() > 0.85 ? 60 : 6);
    const a = 0.04 + rand() * 0.3;
    g.fillStyle = `rgba(238,237,231,${a})`;
    g.fillRect(0, y, 512, h);
  }
  for (let i = 0; i < 8; i++) {
    const x = rand() * 512;
    g.fillStyle = `rgba(238,237,231,${0.05 + rand() * 0.2})`;
    g.fillRect(x, 0, 1 + rand() * 3, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function loadAssets(onProgress: (v: number) => void): Promise<LoadedAssets> {
  const loader = new THREE.TextureLoader();
  const urls = [...MEMORY_SOURCES, PORTAL_SOURCE];
  let done = 0;
  const total = urls.length + 1; // +1 for fonts

  const report = (): void => {
    done += 1;
    onProgress(done / total);
  };

  const texPromises = urls.map(async (u, i) => {
    const t = await loadTexture(loader, u);
    report();
    return t ?? proceduralTexture(i + 3);
  });

  const fontsReady = ('fonts' in document ? document.fonts.ready : Promise.resolve()).then(report);

  const [textures] = await Promise.all([Promise.all(texPromises), fontsReady]);

  return {
    memoryTextures: textures.slice(0, MEMORY_SOURCES.length),
    portalTexture: textures[MEMORY_SOURCES.length],
  };
}
