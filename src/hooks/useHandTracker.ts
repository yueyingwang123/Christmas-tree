import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { LuminaGestureEngine } from '../gestures/gestureEngine';
import type { GestureDebugSnapshot, NormalizedLandmark } from '../gestures/types';
import type {
  ActiveHandStreamPayload,
  GestureId,
  RibbonInteractionState,
  TreeLifecycleState,
} from '../types/lumina';

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const FINGERTIP_INDICES = new Set([4, 8, 12, 16, 20]);

export type CameraStatus = 'idle' | 'requesting' | 'loading_model' | 'active' | 'error';

interface UseHandTrackerOptions {
  lifecycleState: TreeLifecycleState;
  debugMode: boolean;
  onGestureTriggered: (gesture: Exclude<GestureId, 'NONE'>) => void;
  onActiveHandStream: (payload: ActiveHandStreamPayload) => void;
}

export function useHandTracker({
  lifecycleState,
  debugMode,
  onGestureTriggered,
  onActiveHandStream,
}: UseHandTrackerOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const engineRef = useRef<LuminaGestureEngine>(new LuminaGestureEngine());
  const circleTrailRef = useRef<Array<{ x: number; y: number; t: number }>>([]);

  const lifecycleRef = useRef(lifecycleState);
  lifecycleRef.current = lifecycleState;

  const debugRef = useRef(debugMode);
  debugRef.current = debugMode;

  const onTriggerRef = useRef(onGestureTriggered);
  onTriggerRef.current = onGestureTriggered;

  const onActiveHandRef = useRef(onActiveHandStream);
  onActiveHandRef.current = onActiveHandStream;

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [debugSnapshot, setDebugSnapshot] = useState<GestureDebugSnapshot>({
    handCount: 0,
    recognizedGesture: 'NONE',
    candidateGesture: 'NONE',
    confidence: 0,
    confirmationProgress: 0,
    interactionState: lifecycleState,
    ribbonState: 'IDLE',
    blockedReason: null,
    hands: [],
    statusReason: 'Click Start Experience to activate camera',
  });

  const drawLandmarks = useCallback(
    (hands: NormalizedLandmark[][], lifecycle: TreeLifecycleState, now: number) => {
      const canvas = overlayCanvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;

      const width = video.videoWidth || 640;
      const height = video.videoHeight || 480;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      // Keep and draw luminous golden index trail during INITIAL circle-to-grow stage
      if (lifecycle === 'INITIAL' && hands.length > 0 && hands[0]?.[8]) {
        const tip = hands[0][8];
        circleTrailRef.current.push({ x: (1 - tip.x) * width, y: tip.y * height, t: now });
        while (
          circleTrailRef.current.length > 0 &&
          (now - circleTrailRef.current[0].t > 1600 || circleTrailRef.current.length > 48)
        ) {
          circleTrailRef.current.shift();
        }
      } else {
        circleTrailRef.current = [];
      }

      if (circleTrailRef.current.length > 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(255, 224, 120, 0.9)';
        ctx.shadowBlur = 12;
        for (let i = 1; i < circleTrailRef.current.length; i++) {
          const p0 = circleTrailRef.current[i - 1];
          const p1 = circleTrailRef.current[i];
          const alpha = (i / circleTrailRef.current.length) * 0.85;
          ctx.strokeStyle = `rgba(255, 224, 122, ${alpha.toFixed(2)})`;
          ctx.lineWidth = 2 + (i / circleTrailRef.current.length) * 4;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (hands.length === 0) return;

      for (let h = 0; h < hands.length; h++) {
        const lm = hands[h];
        const isSecondHand = h > 0;
        const tipGlowColor = isSecondHand ? '#A855F7' : '#FF7EB6';
        const tipFillColor = isSecondHand ? '#C084FC' : '#F48FB1';
        const boneGlow = isSecondHand ? 'rgba(192, 132, 252, 0.85)' : 'rgba(255, 245, 225, 0.9)';

        // Luminous white skeleton connectors
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 252, 246, 0.94)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = boneGlow;
        ctx.shadowBlur = 9;
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = lm[a];
          const pb = lm[b];
          if (!pa || !pb) continue;
          ctx.moveTo((1 - pa.x) * width, pa.y * height);
          ctx.lineTo((1 - pb.x) * width, pb.y * height);
        }
        ctx.stroke();
        ctx.restore();

        // Bright glowing knuckle joints + vivid highlighted fingertips
        ctx.save();
        for (let i = 0; i < lm.length; i++) {
          const p = lm[i];
          const px = (1 - p.x) * width;
          const py = p.y * height;
          const isTip = FINGERTIP_INDICES.has(i);

          if (isTip) {
            // Outer luminous color halo + bright core
            ctx.shadowColor = tipGlowColor;
            ctx.shadowBlur = 16;
            ctx.beginPath();
            ctx.arc(px, py, 6.8, 0, Math.PI * 2);
            ctx.fillStyle = tipFillColor;
            ctx.fill();

            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.arc(px, py, 3.0, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFDF9';
            ctx.fill();
          } else {
            ctx.shadowColor = isSecondHand ? '#C084FC' : 'rgba(255, 250, 238, 0.95)';
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(px, py, 4.2, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
          }
        }
        ctx.restore();
      }
    },
    []
  );

  const stopTracking = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (landmarkerRef.current) {
      landmarkerRef.current.close();
      landmarkerRef.current = null;
    }
    lastVideoTimeRef.current = -1;
    engineRef.current.reset();
    onActiveHandRef.current({ handCount: 0, primaryHand: null, photoPinchHeld: false });
    const canvas = overlayCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setCameraStatus('idle');
    setErrorMessage(null);
  }, []);

  const startTracking = useCallback(async () => {
    if (cameraStatus === 'requesting' || cameraStatus === 'loading_model' || cameraStatus === 'active') {
      return;
    }
    setErrorMessage(null);
    setCameraStatus('requesting');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus('error');
      setErrorMessage('Camera API is unavailable in this browser or insecure context.');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: false,
      });
      streamRef.current = stream;
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Please allow camera access in your browser settings and try again.'
          : err instanceof DOMException && err.name === 'NotFoundError'
            ? 'No webcam device was found on this system.'
            : 'Unable to access your webcam. Please check camera permissions and hardware.';
      setCameraStatus('error');
      setErrorMessage(msg);
      return;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      try {
        await videoRef.current.play();
      } catch {
        // Ignore play interruption
      }
    }

    setCameraStatus('loading_model');

    try {
      const vision = await FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}mediapipe/wasm`);
      let landmarker: HandLandmarker;
      try {
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `${import.meta.env.BASE_URL}mediapipe/hand_landmarker.task`,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      } catch {
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `${import.meta.env.BASE_URL}mediapipe/hand_landmarker.task`,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      }

      if (!streamRef.current) {
        landmarker.close();
        return;
      }

      landmarkerRef.current = landmarker;
      setCameraStatus('active');

      let uiUpdateCounter = 0;
      const detectLoop = () => {
        const video = videoRef.current;
        const lmInstance = landmarkerRef.current;
        if (!video || !lmInstance || !streamRef.current) return;

        if (video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          const now = performance.now();
          try {
            const result = lmInstance.detectForVideo(video, now);
            const hands = (result.landmarks || []) as NormalizedLandmark[][];
            const handedness = (result.handednesses || []).map(
              (h) => h[0]?.categoryName || 'Unknown'
            );

            drawLandmarks(hands, lifecycleRef.current, now);

            const evalResult = engineRef.current.evaluate(
              hands,
              handedness,
              lifecycleRef.current,
              now
            );

            if (evalResult.triggeredGesture !== 'NONE') {
              onTriggerRef.current(evalResult.triggeredGesture);
            }

            // Stream primary hand coordinates & pinch hold every frame (ref-driven, zero React re-render)
            onActiveHandRef.current({
              handCount: hands.length,
              primaryHand: evalResult.primaryHand,
              photoPinchHeld: evalResult.photoPinchHeld,
            });

            uiUpdateCounter++;
            if (uiUpdateCounter % 2 === 0 || evalResult.triggeredGesture !== 'NONE') {
              setDebugSnapshot(evalResult.debug);
            }
          } catch {
            // Skip transient frame error
          }
        }

        rafRef.current = requestAnimationFrame(detectLoop);
      };

      rafRef.current = requestAnimationFrame(detectLoop);
    } catch {
      stopTracking();
      setCameraStatus('error');
      setErrorMessage(
        'Failed to initialize MediaPipe Hand Landmarker model. Please reload and try again.'
      );
    }
  }, [cameraStatus, drawLandmarks, stopTracking]);

  const setAnimationLock = useCallback((ms: number) => {
    engineRef.current.setAnimationLock(ms);
  }, []);

  const setRibbonDebugState = useCallback((s: RibbonInteractionState) => {
    engineRef.current.setRibbonState(s);
  }, []);

  const resetGestureEngine = useCallback(() => {
    engineRef.current.reset();
  }, []);

  useEffect(() => {
    return () => {
      stopTracking();
    };
  }, [stopTracking]);

  return {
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
  };
}
