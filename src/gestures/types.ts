import type {
  GestureId,
  HandTrackerPoint,
  RibbonInteractionState,
  TreeLifecycleState,
} from '../types/lumina';

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

export interface FingerExtensions {
  thumb: number;
  index: number;
  middle: number;
  ring: number;
  pinky: number;
}

export interface FingerJointAngles {
  thumbMcpDeg: number;
  thumbIpDeg: number;
  indexPipDeg: number;
  indexDipDeg: number;
  middlePipDeg: number;
  ringPipDeg: number;
  pinkyPipDeg: number;
}

export interface HandDebugMetrics {
  handIndex: number;
  handedness: string;
  palmSize: number;
  extensions: FingerExtensions;
  jointAngles: FingerJointAngles;
  thumbIndexDistance: number;
  pinchState: 'OPEN' | 'PINCHING' | 'LOCKED_AFTER_TRIGGER';
  pinchDurationMs: number;
  tipVelocity: number;
  circularDirection: 'NONE' | 'CW' | 'CCW';
  circularSweepRad: number;
  iLoveYouConfidence: number;
  isILoveYouPose: boolean;
  isIndexPointPose: boolean;
  isShakaPose: boolean;
  isOpenPalmPose: boolean;
  isFistPose: boolean;
  isVSignPose: boolean;
}

export interface GestureDebugSnapshot {
  handCount: number;
  recognizedGesture: GestureId;
  candidateGesture: GestureId;
  confidence: number;
  confirmationProgress: number; // 0..1
  interactionState: TreeLifecycleState;
  ribbonState: RibbonInteractionState;
  blockedReason: string | null;
  hands: HandDebugMetrics[];
  statusReason: string;
}

export interface GestureEvaluationResult {
  triggeredGesture: GestureId;
  activePose: GestureId;
  primaryHand: HandTrackerPoint | null;
  photoPinchHeld: boolean;
  debug: GestureDebugSnapshot;
}
