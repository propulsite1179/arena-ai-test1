import { useCallback, useEffect, useRef, useState } from 'react';
import { useExperience } from './stores/experience';
import { Boot } from './ui/Boot';
import { Hud } from './ui/Hud';
import { Captions } from './ui/Captions';
import { Cursor } from './ui/Cursor';
import { SystemMenu } from './ui/SystemMenu';
import { Artifact } from './ui/Artifact';
import { Grain } from './ui/Grain';
import { Experience } from './three/Experience';
import { loadAssets, type LoadedAssets } from './systems/assets';
import { interaction } from './systems/interaction';
import { timeline } from './systems/timeline';
import { runtime } from './systems/runtime';
import { audio } from './audio/AudioEngine';
import { session } from './systems/session';

export default function App(): React.JSX.Element {
  const phase = useExperience((s) => s.phase);
  const setPhase = useExperience((s) => s.setPhase);
  const setZone = useExperience((s) => s.setZone);
  const setLoadProgress = useExperience((s) => s.setLoadProgress);
  const soundOn = useExperience((s) => s.soundOn);
  const setSound = useExperience((s) => s.setSound);
  const quality = useExperience((s) => s.quality);
  const qualityAuto = useExperience((s) => s.qualityAuto);
  const reducedMotion = useExperience((s) => s.reducedMotion);
  const setMetrics = useExperience((s) => s.setMetrics);
  const caps = useExperience((s) => s.caps);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const veilTextRef = useRef<HTMLDivElement>(null);
  const expRef = useRef<Experience | null>(null);
  const assetsRef = useRef<LoadedAssets | null>(null);
  const [glFailed, setGlFailed] = useState(!caps.webgl2);
  const singularityLock = useRef(false);

  // ---- boot: real preload ---------------------------------------------------
  useEffect(() => {
    interaction.start();
    timeline.start();
    let cancelled = false;
    void loadAssets((v) => {
      if (!cancelled) setLoadProgress(v);
    }).then((assets) => {
      if (!cancelled) assetsRef.current = assets;
    });
    return () => {
      cancelled = true;
      interaction.dispose();
      timeline.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- singularity sequence ---------------------------------------------------
  const runSingularity = useCallback((): void => {
    if (singularityLock.current) return;
    singularityLock.current = true;
    const veil = veilRef.current;
    const riseS = 2.4;
    void audio.singularity(riseS);

    // white flash timed to the audio cut
    window.setTimeout(() => {
      if (veil) {
        veil.style.transition = 'opacity 90ms linear';
        veil.style.opacity = '1';
      }
      // brief pure white silence, then the message appears in the light
      window.setTimeout(() => {
        veilTextRef.current?.classList.add('on');
      }, 1100);
      // hold the message, then reveal the artifact
      window.setTimeout(() => {
        const exp = expRef.current;
        const m = {
          duration: runtime.elapsed,
          curiosity: Math.min(1, ((exp?.archiveTouches ?? 0) / 8) * 0.6 + Math.min(1, interaction.metrics.holds / 5) * 0.4),
          entropy: Math.min(1, interaction.metrics.distance / 60000 + (exp?.objectsGrabbed ?? 0) * 0.06),
          velocity: Math.min(1, interaction.metrics.peakSpeed / 6000),
          interactions: interaction.metrics.clicks + interaction.metrics.keys,
          zonesVisited: Math.min(9, runtime.zone + 1),
        };
        setMetrics(m);
        setPhase('artifact');
        audio.restoreAfterSingularity();
        window.setTimeout(() => {
          if (veil) {
            veil.style.transition = 'opacity 2400ms cubic-bezier(0.4, 0, 0.1, 1)';
            veil.style.opacity = '0';
          }
          veilTextRef.current?.classList.remove('on');
          singularityLock.current = false;
        }, 900);
      }, 3800);
    }, riseS * 1000);
  }, [setMetrics, setPhase]);

  // ---- initialize -------------------------------------------------------------
  const initialize = useCallback(
    (withSound: boolean): void => {
      const canvas = canvasRef.current;
      const assets = assetsRef.current;
      if (!canvas || !assets || expRef.current) return;

      if (withSound) {
        void audio.start().then(() => {
          audio.setMuted(false);
          setSound(true);
        });
      } else {
        // still create the context lazily later if user enables sound
        void audio.start();
      }

      try {
        const exp = new Experience(canvas, assets, useExperience.getState().quality, {
          onZoneChange: (z) => {
            setZone(z);
            audio.blip(0.8 + z * 0.12);
          },
          onSingularity: runSingularity,
          onGravityFailure: () => {
            // subtle vibration on supported devices
            try {
              navigator.vibrate?.(60);
            } catch {
              /* unsupported */
            }
          },
        });
        exp.reducedMotion = useExperience.getState().reducedMotion;
        exp.rig.reducedMotion = useExperience.getState().reducedMotion;
        timeline.reducedMotion = useExperience.getState().reducedMotion;
        exp.start();
        expRef.current = exp;
        timeline.unlock();
        setPhase('experience');
      } catch (err) {
        console.error('NULL: renderer failed', err);
        setGlFailed(true);
        setPhase('experience');
      }
    },
    [runSingularity, setPhase, setSound, setZone],
  );

  // ---- reactive settings -----------------------------------------------------
  useEffect(() => {
    if (audio.running !== soundOn) audio.setMuted(!soundOn);
    if (soundOn) void audio.start().then(() => audio.setMuted(false));
  }, [soundOn]);

  useEffect(() => {
    expRef.current?.setQuality(quality, qualityAuto);
  }, [quality, qualityAuto]);

  useEffect(() => {
    if (expRef.current) {
      expRef.current.reducedMotion = reducedMotion;
      expRef.current.rig.reducedMotion = reducedMotion;
    }
    timeline.reducedMotion = reducedMotion;
  }, [reducedMotion]);

  // re-entering from artifact
  useEffect(() => {
    if (phase === 'experience' && singularityLock.current === false && runtime.progress < 0.05) {
      // reset singularity trigger for another pass
      const exp = expRef.current as unknown as { singularityFired?: boolean } | null;
      if (exp && 'singularityFired' in exp) exp.singularityFired = false;
    }
  }, [phase]);

  useEffect(() => {
    return () => {
      expRef.current?.dispose();
      expRef.current = null;
      audio.dispose();
    };
  }, []);

  return (
    <>
      <a href="#experience-info" className="skip">
        SKIP CINEMATIC — READ ABOUT NULL
      </a>

      <canvas ref={canvasRef} className="gl" aria-hidden="true" />

      {glFailed && phase === 'experience' && (
        <div className="boot" role="main">
          <div className="boot-inner on">
            <h1 className="boot-title">NULL</h1>
            <div className="boot-sub">
              YOUR DEVICE CANNOT RENDER THE WORLD.
              <br />
              BUT NULL STILL REMEMBERS: {session.seed}
            </div>
          </div>
        </div>
      )}

      {(phase === 'void' || phase === 'boot') && <Boot onInitialize={initialize} />}

      <Captions />
      <Grain />
      <Hud />
      <SystemMenu />
      <Artifact />
      <Cursor />

      <div ref={veilRef} className="veil" aria-hidden="true">
        <div ref={veilTextRef} className="veil-text">
          NULL HAS REMEMBERED YOU.
        </div>
      </div>

      <div id="experience-info" className="sr-only" role="note">
        NULL — The Last Website. An experimental audiovisual journey through the last fragment of a
        disappeared network. Scroll or use arrow keys to move through nine zones: Awakening,
        Descent, Inner World, Memory Archive, Gravity Failure, Signal, Collapse, Singularity and
        the final Artifact — a generative poster of your visit. Press Escape for system options
        including sound, reduced motion and quality settings.
      </div>
    </>
  );
}
