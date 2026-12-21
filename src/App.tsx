import { useCallback, useEffect, useRef, useState } from 'react';
import { Bug, Camera, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { DebugTelemetryPanel } from './components/DebugTelemetryPanel';
import { GestureGuidePanel } from './components/GestureGuidePanel';
import { PhotoGalleryPanel } from './components/PhotoGalleryPanel';
import { useHandTracker } from './hooks/useHandTracker';
import { LuminaScene } from './scene/LuminaScene';
import type { ZoomedPolaroidTarget } from './scene/PolaroidMemories';
import {
  GESTURE_LABELS,
  type ActiveHandStreamPayload,
  type GestureId,
  type GestureNotification,
  type RibbonInteractionState,
  type TreeLifecycleState,
  type TreePolaroidOrnament,
  type UploadedPhoto,
} from './types/lumina';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_TREE_POLAROIDS = 20;

export default function App() {
  const [lifecycleState, setLifecycleState] = useState<TreeLifecycleState>('INITIAL');
  const [debugMode, setDebugMode] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [leftTab, setLeftTab] = useState<'photos' | 'gestures'>('photos');

  // Independent 3D effect states
  const [snowmanState, setSnowmanState] = useState<{ visible: boolean; spawnedAt: number }>({
    visible: false,
    spawnedAt: 0,
  });
  const [snowfallState, setSnowfallState] = useState<{ until: number; intensity: number }>({
    until: 0,
    intensity: 1,
  });
  const [fireworkToken, setFireworkToken] = useState<number>(0);
  const [giftsState, setGiftsState] = useState<{ visible: boolean; spawnedAt: number }>({
    visible: false,
    spawnedAt: 0,
  });

  // Shaka (🤙) Ribbon Mode arm token + active hand proximity stream + reset token
  const [ribbonArmToken, setRibbonArmToken] = useState<number>(0);
  const [ribbonResetToken, setRibbonResetToken] = useState<number>(0);
  const activeHandRef = useRef<ActiveHandStreamPayload>({
    handCount: 0,
    primaryHand: null,
    photoPinchHeld: false,
  });
  const prevRibbonStateRef = useRef<RibbonInteractionState>('IDLE');

  // Personal photos, permanent branch-attached Polaroid ornaments & pinch-zoomed Polaroid
  const [uploadedPhotos, setUploadedPhotos] = useState<UploadedPhoto[]>([]);
  const [treePolaroids, setTreePolaroids] = useState<TreePolaroidOrnament[]>([]);
  const [zoomedPolaroid, setZoomedPolaroid] = useState<ZoomedPolaroidTarget | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const photoCursorRef = useRef<number>(0);
  const ornamentSlotCursorRef = useRef<number>(0);
  const uploadedPhotosRef = useRef<UploadedPhoto[]>([]);
  uploadedPhotosRef.current = uploadedPhotos;
  const treePolaroidsRef = useRef<TreePolaroidOrnament[]>([]);
  treePolaroidsRef.current = treePolaroids;

  // Contextual banner notification
  const [notification, setNotification] = useState<GestureNotification | null>(null);
  const notifTimerRef = useRef<number | null>(null);

  const showNotification = useCallback(
    (gesture: GestureId, label: string, subtext?: string) => {
      if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
      const id = Date.now();
      setNotification({ id, gesture, label, subtext, timestamp: id });
      notifTimerRef.current = window.setTimeout(() => {
        setNotification((prev) => (prev?.id === id ? null : prev));
      }, 2900);
    },
    []
  );

  // Keyboard shortcut: D toggles Debug Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'd' || e.key === 'D') {
        setDebugMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Revoke object URLs and dispose sound engine on unmount
  useEffect(() => {
    return () => {
      uploadedPhotosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
      soundEngine.dispose();
      if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
    };
  }, []);

  const handleTreeGrowthComplete = useCallback(() => {
    setLifecycleState((prev) => (prev === 'TREE_GROWTH' ? 'FORMED' : prev));
  }, []);

  const handleGestureTriggered = useCallback(
    (gesture: Exclude<GestureId, 'NONE'>) => {
      const now = performance.now();

      switch (gesture) {
        case 'CLOCKWISE_CIRCLE': {
          if (lifecycleState === 'INITIAL') {
            setLifecycleState('TREE_GROWTH');
            soundEngine.playTreeGrowthChimes();
            showNotification(gesture, GESTURE_LABELS[gesture]);
          }
          break;
        }
        case 'V_SIGN': {
          setSnowmanState({ visible: true, spawnedAt: now });
          soundEngine.playSnowmanAppear();
          showNotification(gesture, GESTURE_LABELS[gesture]);
          break;
        }
        case 'INDEX_POINT': {
          setSnowfallState((prev) => {
            const isAlreadySnowing = prev.until > now;
            return {
              until: now + 18000,
              intensity: isAlreadySnowing ? Math.min(2.2, prev.intensity + 0.3) : 1.15,
            };
          });
          soundEngine.playSnowfallSparkle();
          showNotification(gesture, GESTURE_LABELS[gesture]);
          break;
        }
        case 'OPEN_PALM': {
          if (lifecycleState === 'FORMED') {
            setLifecycleState('CHAOS');
            soundEngine.playChaosDisperse();
            showNotification(gesture, GESTURE_LABELS[gesture]);
          }
          break;
        }
        case 'FIST': {
          if (lifecycleState === 'CHAOS') {
            setLifecycleState('FORMED');
            soundEngine.playFormedReconstruct();
            showNotification(gesture, GESTURE_LABELS[gesture]);
          }
          break;
        }
        case 'I_LOVE_YOU': {
          setFireworkToken((t) => t + 1);
          soundEngine.playFireworkBurst();
          showNotification(gesture, GESTURE_LABELS[gesture]);
          break;
        }
        case 'SHAKA_SIGN': {
          setRibbonArmToken((n) => n + 1);
          showNotification(
            gesture,
            GESTURE_LABELS[gesture],
            'Move your hand toward the Christmas tree to automatically wrap the golden ribbon'
          );
          break;
        }
        case 'TWO_HAND_HEART': {
          setGiftsState({ visible: true, spawnedAt: now });
          soundEngine.playGiftsAppear();
          showNotification(gesture, GESTURE_LABELS[gesture]);
          break;
        }
        case 'PHOTO_PINCH': {
          const pool = uploadedPhotosRef.current;
          if (pool.length === 0) {
            showNotification(
              gesture,
              'Upload Photos First 📸',
              'Add your photos on the left before pinching to zoom them'
            );
            return;
          }

          const idx = photoCursorRef.current % pool.length;
          const chosen = pool[idx];
          photoCursorRef.current += 1;

          const existing = treePolaroidsRef.current.find((p) => p.photoId === chosen.id);
          let targetInstanceId: string;

          if (existing) {
            targetInstanceId = existing.instanceId;
          } else {
            const slotIndex = ornamentSlotCursorRef.current % MAX_TREE_POLAROIDS;
            ornamentSlotCursorRef.current += 1;
            const cleanName = chosen.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
            const newOrnament: TreePolaroidOrnament = {
              instanceId: `${chosen.id}-${Date.now()}-${slotIndex}`,
              photoId: chosen.id,
              url: chosen.url,
              caption: cleanName || `Winter Memory #${idx + 1}`,
              aspectRatio: chosen.aspectRatio,
              slotIndex,
              spawnedAt: now,
            };
            targetInstanceId = newOrnament.instanceId;
            setTreePolaroids((prev) => {
              const next = [...prev, newOrnament];
              return next.length > MAX_TREE_POLAROIDS
                ? next.slice(next.length - MAX_TREE_POLAROIDS)
                : next;
            });
          }

          setZoomedPolaroid({ instanceId: targetInstanceId, triggeredAt: now });
          soundEngine.playPhotoSummon();
          const cleanLabel = chosen.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
          showNotification(
            gesture,
            GESTURE_LABELS[gesture],
            `${cleanLabel || 'Memory'} (${idx + 1}/${pool.length}) · Hold pinch to view, release to tuck back`
          );
          break;
        }
      }
    },
    [lifecycleState, showNotification]
  );

  const handleActiveHandStream = useCallback((payload: ActiveHandStreamPayload) => {
    activeHandRef.current = payload;
  }, []);

  const {
    videoRef,
    overlayCanvasRef,
    cameraStatus,
    errorMessage,
    debugSnapshot,
    startTracking,
    stopTracking,
    setAnimationLock,
    setRibbonDebugState,
    resetGestureEngine,
  } = useHandTracker({
    lifecycleState,
    debugMode,
    onGestureTriggered: (g) => {
      if (g === 'CLOCKWISE_CIRCLE') setAnimationLock(4400);
      handleGestureTriggered(g);
    },
    onActiveHandStream: handleActiveHandStream,
  });

  const handleRibbonStateChange = useCallback(
    (nextState: RibbonInteractionState) => {
      setRibbonDebugState(nextState);
      const prev = prevRibbonStateRef.current;
      prevRibbonStateRef.current = nextState;

      if (nextState === 'RIBBON_WRAPPING' && prev !== 'RIBBON_WRAPPING') {
        soundEngine.playRibbonGlow();
        showNotification(
          'SHAKA_SIGN',
          'Wrapping Golden Ribbon ✨',
          'Tree contact confirmed — weaving golden light spiral'
        );
      } else if (nextState === 'RIBBON_ATTACHED' && prev === 'RIBBON_WRAPPING') {
        showNotification(
          'SHAKA_SIGN',
          'Golden Ribbon Attached ✨',
          'Show 🤙 and touch the tree again to add another layer'
        );
      }
    },
    [setRibbonDebugState, showNotification]
  );

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEngine.setEnabled(next);
  };

  const handleStartExperience = () => {
    if (!soundEnabled) {
      setSoundEnabled(true);
      soundEngine.setEnabled(true);
    }
    void startTracking();
  };

  const handleResetExperience = () => {
    setLifecycleState('INITIAL');
    setSnowmanState({ visible: false, spawnedAt: 0 });
    setSnowfallState({ until: 0, intensity: 1 });
    setGiftsState({ visible: false, spawnedAt: 0 });
    setZoomedPolaroid(null);
    setRibbonArmToken(0);
    setRibbonResetToken((n) => n + 1);
    photoCursorRef.current = 0;
    resetGestureEngine();
    setNotification(null);
  };

  const handleUploadFiles = (fileList: FileList) => {
    setUploadError(null);
    const files = Array.from(fileList);

    files.forEach((file) => {
      const extValid = /\.(jpe?g|png|webp)$/i.test(file.name);
      if (!ALLOWED_IMAGE_TYPES.has(file.type) && !extValid) {
        setUploadError(`Unsupported format for "${file.name}". Please upload JPG, PNG, or WebP images.`);
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const aspect = img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
        const entry: UploadedPhoto = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          url: objectUrl,
          name: file.name,
          aspectRatio: aspect,
          uploadedAt: Date.now(),
        };
        setUploadedPhotos((prev) => [...prev, entry]);

        // Automatically hang each uploaded Polaroid onto the Christmas tree branches
        const slotIndex = ornamentSlotCursorRef.current % MAX_TREE_POLAROIDS;
        ornamentSlotCursorRef.current += 1;
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
        const ornament: TreePolaroidOrnament = {
          instanceId: `${entry.id}-${slotIndex}`,
          photoId: entry.id,
          url: objectUrl,
          caption: cleanName || `Winter Memory #${slotIndex + 1}`,
          aspectRatio: aspect,
          slotIndex,
          spawnedAt: performance.now(),
        };
        setTreePolaroids((prev) => {
          const next = [...prev, ornament];
          return next.length > MAX_TREE_POLAROIDS
            ? next.slice(next.length - MAX_TREE_POLAROIDS)
            : next;
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        setUploadError(`Could not load "${file.name}". The file may be corrupted.`);
      };
      img.src = objectUrl;
    });
  };

  const handleRemovePhoto = (id: string) => {
    setUploadedPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((p) => p.id !== id);
    });
    setTreePolaroids((prev) => prev.filter((p) => p.photoId !== id));
    setZoomedPolaroid((prev) => (prev && prev.instanceId.startsWith(id) ? null : prev));
  };

  const handleClearOrnaments = () => {
    setTreePolaroids([]);
    setZoomedPolaroid(null);
    photoCursorRef.current = 0;
    ornamentSlotCursorRef.current = 0;
  };

  const handleInspectPhoto = (photoId: string) => {
    const existing = treePolaroidsRef.current.find((p) => p.photoId === photoId);
    if (existing) {
      setZoomedPolaroid({ instanceId: existing.instanceId, triggeredAt: performance.now() });
      soundEngine.playPhotoSummon();
    }
  };

  const interactionHint =
    cameraStatus !== 'active'
      ? 'Click Start Experience to enable camera hand tracking'
      : lifecycleState === 'INITIAL'
        ? 'Draw a clockwise circle with your index finger to grow the golden tree'
        : lifecycleState === 'TREE_GROWTH'
          ? 'Golden tree ascending…'
          : lifecycleState === 'CHAOS'
            ? 'Chaos active · Make a fist to reform the tree or pinch to enlarge a Polaroid'
            : 'Pinch enlarges Polaroid · Point ☝️ snow · 🤟 fireworks · 🤙 + touch wraps ribbon';

  const cameraLabel =
    cameraStatus === 'active'
      ? 'Camera Live'
      : cameraStatus === 'requesting'
        ? 'Requesting Camera'
        : cameraStatus === 'loading_model'
          ? 'Loading Hand Tracker'
          : cameraStatus === 'error'
            ? 'Camera Error'
            : 'Camera Standby';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#050807] text-[#F4EFE6] lg:flex-row">
      {/* LEFT PANEL (~45%): Webcam Feed, Controls, Debug Telemetry & Polaroid Upload */}
      <aside className="flex h-[52vh] w-full flex-col border-b border-[#D4AF37]/20 bg-[#070C0A] lg:h-full lg:w-[45%] lg:border-b-0 lg:border-r">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
          <span className="font-serif text-2xl font-semibold tracking-[0.14em] text-[#F4EFE6] whitespace-nowrap shrink-0">
            LUMINA
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              title={soundEnabled ? 'Mute sound' : 'Enable sound'}
              className="inline-flex min-h-[36px] items-center gap-1.5 border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#D8D3C8] transition-colors hover:border-[#D4AF37]/50 hover:text-[#FAF6EE] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-[#D4AF37]" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Sound Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDebugMode((d) => !d)}
              title="Toggle Debug Mode (D)"
              className={`inline-flex min-h-[36px] items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                debugMode
                  ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#F6E2A6]'
                  : 'border-white/15 bg-white/5 text-[#D8D3C8] hover:border-[#D4AF37]/50'
              }`}
            >
              <Bug className="h-3.5 w-3.5" />
              <span>Debug (D)</span>
            </button>

            <button
              type="button"
              onClick={handleResetExperience}
              title="Reset Experience"
              className="inline-flex min-h-[36px] items-center gap-1.5 border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#D8D3C8] transition-colors hover:border-[#D4AF37]/50 hover:text-[#FAF6EE] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            {cameraStatus === 'active' ? (
              <button
                type="button"
                onClick={stopTracking}
                className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#8C1626] bg-[#6B0F1A]/40 px-3 py-1.5 text-xs font-semibold text-[#FAF6EE] transition-colors hover:bg-[#8C1626]/60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartExperience}
                disabled={cameraStatus === 'requesting' || cameraStatus === 'loading_model'}
                className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#D4AF37] bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#080C0A] transition-colors hover:bg-[#E6CE9A] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" />
                {cameraStatus === 'requesting' || cameraStatus === 'loading_model'
                  ? 'Starting…'
                  : 'Start Experience'}
              </button>
            )}
          </div>
        </header>

        {/* Live Mirrored Webcam Feed */}
        <div className="relative flex-1 min-h-[200px] overflow-hidden bg-[#040706]">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full -scale-x-100 object-cover"
          />
          <canvas
            ref={overlayCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />

          {/* Standby / Start Overlay */}
          {cameraStatus === 'idle' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060B09]/92 p-6 text-center">
              <p className="font-serif text-3xl font-medium tracking-wide text-[#F4EFE6] text-balance">
                Grand Luxury Interactive Christmas
              </p>
              <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[#B8B2A6]">
                Control the 3D installation with nine real-time hand gestures and decorate the
                tree branches with your own gold-trimmed Polaroid photographs.
              </p>
              <button
                type="button"
                onClick={handleStartExperience}
                className="mt-5 inline-flex min-h-[42px] items-center gap-2 border border-[#D4AF37] bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#080C0A] transition-colors hover:bg-[#E6CE9A] whitespace-nowrap cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                Start Experience
              </button>
            </div>
          )}

          {/* Loading Overlay */}
          {(cameraStatus === 'requesting' || cameraStatus === 'loading_model') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060B09]/85 p-6 text-center">
              <p className="font-serif text-2xl text-[#E6CE9A]">
                {cameraStatus === 'requesting'
                  ? 'Requesting Camera Access…'
                  : 'Initializing Hand Landmarker…'}
              </p>
              <p className="mt-2 text-xs text-[#A8A49B]">
                Please allow webcam access when prompted.
              </p>
            </div>
          )}

          {/* Error Overlay */}
          {cameraStatus === 'error' && errorMessage && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060B09]/92 p-6 text-center">
              <p className="font-serif text-2xl text-[#F2B8C0]">Camera Unavailable</p>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-[#D8D3C8]">{errorMessage}</p>
              <button
                type="button"
                onClick={handleStartExperience}
                className="mt-4 inline-flex min-h-[38px] items-center gap-2 border border-[#D4AF37] bg-[#D4AF37]/20 px-4 py-2 text-xs font-semibold text-[#F6E2A6] transition-colors hover:bg-[#D4AF37]/30 cursor-pointer"
              >
                Retry Camera
              </button>
            </div>
          )}

          {/* Bottom-of-Webcam Clean Status Line */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-2.5 pt-8">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#D8D3C8]">
                <span className="font-medium text-[#E6CE9A]">{cameraLabel}</span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="tabular-nums">Stage: {lifecycleState}</span>
                {debugSnapshot.recognizedGesture !== 'NONE' && (
                  <>
                    <span aria-hidden="true" className="text-white/30">·</span>
                    <span className="text-[#FAF6EE]">{debugSnapshot.recognizedGesture}</span>
                  </>
                )}
              </div>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[#B8B2A6]">{interactionHint}</p>
          </div>
        </div>

        {/* Debug Mode Telemetry (toggled by D or Debug button) */}
        {debugMode && <DebugTelemetryPanel snapshot={debugSnapshot} />}

        {/* Lower Left Drawer: Personal Polaroid Photos (Priority) & Gesture Guide */}
        <div className="border-t border-white/10 bg-[#070C0A] px-5 py-3.5">
          <div className="mb-3 flex items-center gap-1 border-b border-white/10 pb-2">
            <button
              type="button"
              onClick={() => setLeftTab('photos')}
              className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                leftTab === 'photos'
                  ? 'bg-[#D4AF37]/20 text-[#F6E2A6]'
                  : 'text-[#A8A49B] hover:text-[#F4EFE6]'
              }`}
            >
              Polaroid Photos ({uploadedPhotos.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('gestures')}
              className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                leftTab === 'gestures'
                  ? 'bg-[#D4AF37]/20 text-[#F6E2A6]'
                  : 'text-[#A8A49B] hover:text-[#F4EFE6]'
              }`}
            >
              Nine Gestures Guide
            </button>
          </div>

          {leftTab === 'photos' ? (
            <PhotoGalleryPanel
              photos={uploadedPhotos}
              treeOrnamentCount={treePolaroids.length}
              uploadError={uploadError}
              onUploadFiles={handleUploadFiles}
              onRemovePhoto={handleRemovePhoto}
              onClearOrnaments={handleClearOrnaments}
              onInspectPhoto={handleInspectPhoto}
            />
          ) : (
            <GestureGuidePanel />
          )}
        </div>
      </aside>

      {/* RIGHT PANEL (~55%): Pure Interactive 3D Christmas World */}
      <main className="relative h-[48vh] w-full overflow-hidden bg-[#040706] lg:h-full lg:w-[55%]">
        <LuminaScene
          lifecycleState={lifecycleState}
          onTreeGrowthComplete={handleTreeGrowthComplete}
          snowmanVisible={snowmanState.visible}
          snowmanSpawnedAt={snowmanState.spawnedAt}
          snowfallUntil={snowfallState.until}
          snowfallIntensity={snowfallState.intensity}
          fireworkToken={fireworkToken}
          ribbonArmToken={ribbonArmToken}
          activeHandRef={activeHandRef}
          onRibbonStateChange={handleRibbonStateChange}
          ribbonResetToken={ribbonResetToken}
          giftsVisible={giftsState.visible}
          giftsSpawnedAt={giftsState.spawnedAt}
          treePolaroids={treePolaroids}
          zoomedPolaroid={zoomedPolaroid}
        />

        {/* Subtle Contextual Guidance in INITIAL stage (does not cover tree area) */}
        {lifecycleState === 'INITIAL' && !notification && (
          <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center px-6">
            <div className="border border-[#D4AF37]/30 bg-[#060B09]/88 px-5 py-2.5 text-center">
              <p className="font-serif text-lg tracking-wide text-[#E6CE9A]">
                Awaiting the Golden Circle
              </p>
              <p className="mt-0.5 text-xs text-[#C6C0B4]">
                Raise one hand and trace a clockwise circle with your index finger
              </p>
            </div>
          </div>
        )}

        {/* Brief Gesture Recognition Toast */}
        {notification && (
          <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center px-6">
            <div className="border border-[#D4AF37]/55 bg-[#060B09]/92 px-6 py-2.5 text-center shadow-lg">
              <p className="font-serif text-2xl font-medium tracking-wide text-[#F6E2A6]">
                {notification.label}
              </p>
              {notification.subtext && (
                <p className="mt-0.5 text-xs text-[#D8D3C8]">{notification.subtext}</p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
