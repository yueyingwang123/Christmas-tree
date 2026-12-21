import type {
  GestureId,
  HandTrackerPoint,
  RibbonInteractionState,
  TreeLifecycleState,
} from '../types/lumina';
import {
  clamp01,
  computeAllFingerExtensions,
  computeFingerJointAngles,
  computeIndexMiddleSpreadDeg,
  computePalmSize,
  dist2D,
  dist3D,
  palmLateralDelta,
} from './handMetrics';
import type {
  FingerExtensions,
  FingerJointAngles,
  GestureDebugSnapshot,
  GestureEvaluationResult,
  HandDebugMetrics,
  NormalizedLandmark,
} from './types';

interface TrajectorySample {
  x: number;
  y: number;
  t: number;
  palmSize: number;
}

interface HandTemporalState {
  handFrames: number;
  trajectory: TrajectorySample[];
  pinchState: 'OPEN' | 'PINCHING' | 'LOCKED_AFTER_TRIGGER';
  pinchStartTime: number;
  pinchEdgeTriggered: boolean;
  lastIndexTip: { x: number; y: number; t: number } | null;
  smoothedTipVelocity: number;
  holdVelocities: number[];

  // Single-fire hold-lock for I LOVE YOU (🤟)
  iLoveYouTriggered: boolean;
  iLoveYouLostSince: number;

  // Single-fire hold-lock for Index Point Snowfall (☝️)
  indexPointTriggered: boolean;
  indexPointLostSince: number;

  // Single-fire hold-lock for Shaka Ribbon Mode (🤙)
  shakaTriggered: boolean;
  shakaLostSince: number;
}

function createEmptyHandTemporal(): HandTemporalState {
  return {
    handFrames: 0,
    trajectory: [],
    pinchState: 'OPEN',
    pinchStartTime: 0,
    pinchEdgeTriggered: false,
    lastIndexTip: null,
    smoothedTipVelocity: 0,
    holdVelocities: [],

    iLoveYouTriggered: false,
    iLoveYouLostSince: 0,

    indexPointTriggered: false,
    indexPointLostSince: 0,

    shakaTriggered: false,
    shakaLostSince: 0,
  };
}

interface CircleCheckResult {
  isClockwiseCircle: boolean;
  direction: 'NONE' | 'CW' | 'CCW';
  sweepRad: number;
  confidence: number;
}

function analyzeClockwiseCircle(
  samples: TrajectorySample[],
  now: number
): CircleCheckResult {
  const recent = samples.filter((s) => now - s.t <= 2400);
  if (recent.length < 7) {
    return { isClockwiseCircle: false, direction: 'NONE', sweepRad: 0, confidence: 0 };
  }

  const duration = recent[recent.length - 1].t - recent[0].t;
  if (duration < 200) {
    return { isClockwiseCircle: false, direction: 'NONE', sweepRad: 0, confidence: 0 };
  }

  let cx = 0;
  let cy = 0;
  let avgPalm = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const s of recent) {
    cx += s.x;
    cy += s.y;
    avgPalm += s.palmSize;
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }
  cx /= recent.length;
  cy /= recent.length;
  avgPalm /= recent.length;

  const spanX = (maxX - minX) / Math.max(0.03, avgPalm);
  const spanY = (maxY - minY) / Math.max(0.03, avgPalm);
  if (Math.min(spanX, spanY) < 0.22) {
    return { isClockwiseCircle: false, direction: 'NONE', sweepRad: 0, confidence: 0 };
  }

  const radii: number[] = [];
  let quadrantMask = 0;
  for (const s of recent) {
    const dx = s.x - cx;
    const dy = s.y - cy;
    radii.push(Math.hypot(dx, dy));
    if (Math.hypot(dx, dy) > 0.08 * avgPalm) {
      const q = (dx >= 0 ? 0 : 1) + (dy >= 0 ? 0 : 2);
      quadrantMask |= 1 << q;
    }
  }
  const quadrantsVisited =
    ((quadrantMask >> 0) & 1) +
    ((quadrantMask >> 1) & 1) +
    ((quadrantMask >> 2) & 1) +
    ((quadrantMask >> 3) & 1);

  const meanRadius = radii.reduce((a, b) => a + b, 0) / radii.length;
  const normRadius = meanRadius / Math.max(0.03, avgPalm);

  if (normRadius < 0.14 || quadrantsVisited < 3) {
    return { isClockwiseCircle: false, direction: 'NONE', sweepRad: 0, confidence: 0 };
  }

  let variance = 0;
  for (const r of radii) {
    variance += (r - meanRadius) * (r - meanRadius);
  }
  const stdDev = Math.sqrt(variance / radii.length);
  const circularityError = stdDev / Math.max(1e-4, meanRadius);

  let signedSweep = 0;
  let cwSegments = 0;
  let ccwSegments = 0;

  for (let i = 1; i < recent.length; i++) {
    const p0x = recent[i - 1].x - cx;
    const p0y = recent[i - 1].y - cy;
    const p1x = recent[i].x - cx;
    const p1y = recent[i].y - cy;
    const cross = p0x * p1y - p0y * p1x;
    const dot = p0x * p1x + p0y * p1y;
    const dTheta = Math.atan2(cross, dot);
    signedSweep += dTheta;
    if (dTheta > 0.01) cwSegments++;
    else if (dTheta < -0.01) ccwSegments++;
  }

  const totalSignificant = cwSegments + ccwSegments;
  const direction: 'NONE' | 'CW' | 'CCW' =
    signedSweep > 0.4 ? 'CW' : signedSweep < -0.4 ? 'CCW' : 'NONE';

  const cwRatio = totalSignificant > 0 ? cwSegments / totalSignificant : 0;
  const ccwRatio = totalSignificant > 0 ? ccwSegments / totalSignificant : 0;
  const absSweep = Math.abs(signedSweep);
  const isClockwiseMatch =
    signedSweep >= 2.2 &&
    circularityError < 0.90 &&
    cwRatio >= 0.58 &&
    normRadius >= 0.14;
  const isClearReverseLoop =
    signedSweep <= -2.7 &&
    circularityError < 0.85 &&
    ccwRatio >= 0.62 &&
    normRadius >= 0.16;
  const isClockwiseCircle = isClockwiseMatch || isClearReverseLoop;

  const confidence =
    absSweep > 0.4
      ? Math.min(1, (absSweep / 3.2) * (1 - Math.min(0.45, circularityError * 0.4)))
      : 0;

  return {
    isClockwiseCircle,
    direction,
    sweepRad: absSweep,
    confidence,
  };
}

/**
 * Dedicated I LOVE YOU (🤟) classifier using 21 landmarks, joint angles,
 * thumb lateral abduction, middle/ring flexion, pinky reach, and palm orientation.
 * Strictly separates 🤟 from Rock-On / Horns (🤘) where the thumb folds inward over middle/ring.
 */
function classifyILoveYou(
  lm: NormalizedLandmark[],
  palmSize: number,
  ext: FingerExtensions,
  angles: FingerJointAngles,
  tipVelocity: number
): { isPose: boolean; confidence: number } {
  const uprightPalm = lm[0].y > lm[9].y + 0.18 * palmSize;
  if (!uprightPalm) {
    return { isPose: false, confidence: 0 };
  }

  const thumbToIndexMcp = dist3D(lm[4], lm[5]) / palmSize;
  const thumbToMiddlePip = dist3D(lm[4], lm[10]) / palmSize;
  const thumbToRingMcp = dist3D(lm[4], lm[13]) / palmSize;
  const thumbLateralOut = palmLateralDelta(lm[4], lm[5], lm, palmSize);

  const thumbExtended =
    ext.thumb >= 0.50 &&
    angles.thumbMcpDeg >= 130 &&
    angles.thumbIpDeg >= 130 &&
    thumbToIndexMcp >= 0.40 &&
    thumbToMiddlePip >= 0.54 &&
    thumbToRingMcp >= 0.70 &&
    thumbLateralOut >= 0.11;

  if (!thumbExtended) {
    const partialThumb = clamp01((thumbToMiddlePip - 0.38) / 0.35) * ext.thumb * 0.25;
    return { isPose: false, confidence: partialThumb };
  }

  const indexExtendedScore =
    clamp01((ext.index - 0.58) / 0.28) * clamp01((angles.indexPipDeg - 126) / 34);
  const pinkyReach = (dist3D(lm[20], lm[0]) - dist3D(lm[18], lm[0])) / palmSize;
  const pinkyExtendedScore =
    clamp01((ext.pinky - 0.54) / 0.28) *
    clamp01((angles.pinkyPipDeg - 122) / 36) *
    clamp01((pinkyReach - 0.10) / 0.25);

  if (indexExtendedScore < 0.35 || pinkyExtendedScore < 0.35) {
    return { isPose: false, confidence: 0.2 };
  }

  const middleTipToMcp = dist3D(lm[12], lm[9]) / palmSize;
  const ringTipToMcp = dist3D(lm[16], lm[13]) / palmSize;
  const middleFoldedScore =
    clamp01((0.46 - ext.middle) / 0.24) *
    clamp01((132 - angles.middlePipDeg) / 42) *
    clamp01((0.74 - middleTipToMcp) / 0.28);
  const ringFoldedScore =
    clamp01((0.46 - ext.ring) / 0.24) *
    clamp01((132 - angles.ringPipDeg) / 42) *
    clamp01((0.74 - ringTipToMcp) / 0.28);

  if (middleFoldedScore < 0.30 || ringFoldedScore < 0.30) {
    return { isPose: false, confidence: 0.25 };
  }

  const tipsHigherThanFolded =
    lm[8].y < lm[12].y - 0.08 * palmSize && lm[20].y < lm[16].y - 0.05 * palmSize;
  const thumbIndexSpan = dist3D(lm[4], lm[8]) / palmSize;
  const indexPinkySpan = dist3D(lm[8], lm[20]) / palmSize;
  if (!tipsHigherThanFolded || thumbIndexSpan < 0.48 || indexPinkySpan < 0.42) {
    return { isPose: false, confidence: 0.3 };
  }

  const thumbScore =
    clamp01((ext.thumb - 0.48) / 0.32) *
    clamp01((thumbToMiddlePip - 0.50) / 0.35) *
    clamp01((thumbLateralOut - 0.09) / 0.22);

  const stabilityScore = clamp01((1.35 - tipVelocity) / 0.85);

  const confidence =
    thumbScore * 0.28 +
    indexExtendedScore * 0.20 +
    pinkyExtendedScore * 0.20 +
    Math.min(middleFoldedScore, ringFoldedScore) * 0.22 +
    stabilityScore * 0.10;

  return {
    isPose: confidence >= 0.62 && tipVelocity < 1.15,
    confidence,
  };
}

/**
 * Clean single-hand Index Finger Up (☝️) classifier for Snowfall (FORMED / CHAOS only).
 * Index extended upright; middle, ring, pinky folded; thumb not pinching.
 */
function classifyIndexPoint(
  lm: NormalizedLandmark[],
  palmSize: number,
  ext: FingerExtensions,
  angles: FingerJointAngles,
  thumbIndexDist: number
): boolean {
  const indexExtended =
    ext.index >= 0.70 &&
    angles.indexPipDeg >= 138 &&
    lm[8].y < lm[5].y - 0.16 * palmSize;

  const othersFolded =
    ext.middle <= 0.48 &&
    ext.ring <= 0.48 &&
    ext.pinky <= 0.48 &&
    angles.middlePipDeg <= 135;

  const indexClearAboveOthers =
    lm[8].y < lm[12].y - 0.14 * palmSize &&
    lm[8].y < lm[16].y - 0.14 * palmSize &&
    lm[8].y < lm[20].y - 0.12 * palmSize;

  return indexExtended && othersFolded && indexClearAboveOthers && thumbIndexDist >= 0.35;
}

/**
 * Clean Shaka / "666" (🤙) classifier for Golden Ribbon Mode.
 * Thumb & little finger clearly extended; index, middle, and ring fingers folded.
 * Completely disjoint from PHOTO_PINCH (thumb-index apart, index folded) and I_LOVE_YOU (index folded).
 */
function classifyShakaSign(
  lm: NormalizedLandmark[],
  palmSize: number,
  ext: FingerExtensions,
  angles: FingerJointAngles,
  thumbIndexDist: number
): boolean {
  const thumbExtended =
    ext.thumb >= 0.45 &&
    angles.thumbMcpDeg >= 122 &&
    dist3D(lm[4], lm[5]) / palmSize >= 0.34 &&
    thumbIndexDist >= 0.34;

  const pinkyReach = (dist3D(lm[20], lm[0]) - dist3D(lm[18], lm[0])) / palmSize;
  const pinkyExtended =
    ext.pinky >= 0.50 &&
    angles.pinkyPipDeg >= 118 &&
    pinkyReach >= 0.08;

  const centerThreeFolded =
    ext.index <= 0.48 &&
    ext.middle <= 0.48 &&
    ext.ring <= 0.48 &&
    angles.indexPipDeg <= 138 &&
    angles.middlePipDeg <= 138;

  return thumbExtended && pinkyExtended && centerThreeFolded;
}

export class LuminaGestureEngine {
  private handStates: Map<string, HandTemporalState> = new Map();
  private candidateGesture: GestureId = 'NONE';
  private candidateFrames = 0;
  private cooldowns: Partial<Record<GestureId, number>> = {};
  private lastGlobalTriggerTime = 0;
  private activeAnimationLockUntil = 0;
  private currentRibbonState: RibbonInteractionState = 'IDLE';

  public setRibbonState(state: RibbonInteractionState): void {
    this.currentRibbonState = state;
  }

  public reset(): void {
    this.handStates.clear();
    this.candidateGesture = 'NONE';
    this.candidateFrames = 0;
    this.cooldowns = {};
    this.lastGlobalTriggerTime = 0;
    this.activeAnimationLockUntil = 0;
    this.currentRibbonState = 'IDLE';
  }

  public setAnimationLock(durationMs: number): void {
    this.activeAnimationLockUntil = Math.max(
      this.activeAnimationLockUntil,
      performance.now() + durationMs
    );
  }

  private getState(key: string): HandTemporalState {
    let state = this.handStates.get(key);
    if (!state) {
      state = createEmptyHandTemporal();
      this.handStates.set(key, state);
    }
    return state;
  }

  public evaluate(
    rawHands: NormalizedLandmark[][],
    handednessLabels: string[],
    lifecycleState: TreeLifecycleState,
    now = performance.now()
  ): GestureEvaluationResult {
    const handCount = rawHands.length;
    const handMetricsList: HandDebugMetrics[] = [];
    const activeKeys = new Set<string>();

    let circleCandidateDetected = false;
    let indexPointDetected = false;
    let indexPointHandKey: string | null = null;
    let photoPinchCandidate = false;
    let photoPinchHandKey: string | null = null;
    let photoPinchHeld = false;
    let iLoveYouDetected = false;
    let iLoveYouHandKey: string | null = null;
    let shakaDetected = false;
    let shakaHandKey: string | null = null;
    let vSignDetected = false;
    let openPalmDetected = false;
    let fistDetected = false;

    const perHandPalms: number[] = [];
    let primaryHand: HandTrackerPoint | null = null;

    for (let i = 0; i < rawHands.length; i++) {
      const lm = rawHands[i];
      if (!lm || lm.length < 21) continue;

      const label = handednessLabels[i] || `Hand_${i}`;
      const key = `${label}_${i}`;
      activeKeys.add(key);

      const tState = this.getState(key);
      tState.handFrames++;
      const palmSize = computePalmSize(lm);
      perHandPalms.push(palmSize);

      const ext = computeAllFingerExtensions(lm, palmSize);
      const angles = computeFingerJointAngles(lm);
      const thumbIndexDist = dist3D(lm[4], lm[8]) / palmSize;

      const tipX = 1 - lm[8].x;
      const tipY = lm[8].y;
      const palmX = 1 - lm[9].x;
      const palmY = lm[9].y;

      let instantVel = 0;
      if (tState.lastIndexTip) {
        const dtSec = Math.max(0.008, (now - tState.lastIndexTip.t) / 1000);
        const moveDist = Math.hypot(tipX - tState.lastIndexTip.x, tipY - tState.lastIndexTip.y);
        instantVel = moveDist / palmSize / dtSec;
      }
      tState.smoothedTipVelocity = tState.smoothedTipVelocity * 0.62 + instantVel * 0.38;
      tState.lastIndexTip = { x: tipX, y: tipY, t: now };

      if (i === 0) {
        primaryHand = {
          x: palmX,
          y: palmY,
          palmSize,
          velocity: tState.smoothedTipVelocity,
        };
      }

      // 1. Index trajectory for clockwise circle (INITIAL stage only — permissive so casual circles track smoothly)
      const isIndexDrawingReady = ext.index > 0.32;
      if (isIndexDrawingReady && lifecycleState === 'INITIAL') {
        tState.trajectory.push({ x: tipX, y: tipY, t: now, palmSize });
        while (tState.trajectory.length > 0 && now - tState.trajectory[0].t > 2400) {
          tState.trajectory.shift();
        }
        if (tState.trajectory.length > 72) tState.trajectory.shift();
      } else if (lifecycleState !== 'INITIAL') {
        tState.trajectory = [];
      }

      const circleResult =
        lifecycleState === 'INITIAL'
          ? analyzeClockwiseCircle(tState.trajectory, now)
          : { isClockwiseCircle: false, direction: 'NONE' as const, sweepRad: 0, confidence: 0 };

      if (circleResult.isClockwiseCircle) {
        circleCandidateDetected = true;
      }

      // 2. Static poses classification
      const spreadDeg = computeIndexMiddleSpreadDeg(lm);

      const isOpenPalmPose =
        ext.thumb > 0.56 &&
        ext.index > 0.74 &&
        ext.middle > 0.74 &&
        ext.ring > 0.74 &&
        ext.pinky > 0.70 &&
        thumbIndexDist > 0.38 &&
        dist2D(lm[8], lm[12]) / palmSize > 0.2;

      const avgTipToPalmCenter =
        (dist3D(lm[8], lm[9]) +
          dist3D(lm[12], lm[9]) +
          dist3D(lm[16], lm[13]) +
          dist3D(lm[20], lm[17])) /
        (4 * palmSize);

      const isFistPose =
        ext.index < 0.36 &&
        ext.middle < 0.36 &&
        ext.ring < 0.36 &&
        ext.pinky < 0.36 &&
        avgTipToPalmCenter < 0.68 &&
        thumbIndexDist > 0.12 &&
        lm[8].y > lm[6].y - 0.04 * palmSize;

      const isVSignPose =
        ext.index > 0.72 &&
        ext.middle > 0.72 &&
        ext.ring < 0.44 &&
        ext.pinky < 0.44 &&
        spreadDeg > 16 &&
        thumbIndexDist > 0.35;

      // 3. Dedicated Single-Hand I LOVE YOU (🤟) Classifier for Fireworks
      const ilyEval =
        handCount === 1
          ? classifyILoveYou(lm, palmSize, ext, angles, tState.smoothedTipVelocity)
          : { isPose: false, confidence: 0 };

      const isILoveYouPose =
        ilyEval.isPose && !isOpenPalmPose && !isVSignPose && !isFistPose;

      if (isILoveYouPose) {
        tState.iLoveYouLostSince = 0;
      } else {
        if (tState.iLoveYouLostSince === 0) tState.iLoveYouLostSince = now;
        if (now - tState.iLoveYouLostSince > 260) {
          tState.iLoveYouTriggered = false;
        }
      }

      if (isILoveYouPose && !tState.iLoveYouTriggered) {
        iLoveYouDetected = true;
        iLoveYouHandKey = key;
      }

      // 4. Shaka / "666" (🤙) Classifier for Golden Ribbon Mode (zero overlap with Pinch or ILY)
      const isShakaPose =
        handCount === 1 &&
        (lifecycleState === 'FORMED' || lifecycleState === 'CHAOS') &&
        tState.handFrames >= 4 &&
        !isILoveYouPose &&
        !isOpenPalmPose &&
        !isVSignPose &&
        !isFistPose &&
        classifyShakaSign(lm, palmSize, ext, angles, thumbIndexDist);

      if (isShakaPose) {
        tState.shakaLostSince = 0;
      } else {
        if (tState.shakaLostSince === 0) tState.shakaLostSince = now;
        if (now - tState.shakaLostSince > 260) {
          tState.shakaTriggered = false;
        }
      }

      if (isShakaPose && !tState.shakaTriggered) {
        shakaDetected = true;
        shakaHandKey = key;
      }

      // 5. Single-Hand Index Finger Up (☝️) Classifier for Snowfall (FORMED / CHAOS)
      const isIndexPointPose =
        handCount === 1 &&
        (lifecycleState === 'FORMED' || lifecycleState === 'CHAOS') &&
        tState.handFrames >= 4 &&
        !isILoveYouPose &&
        !isShakaPose &&
        !isVSignPose &&
        !isOpenPalmPose &&
        !isFistPose &&
        classifyIndexPoint(lm, palmSize, ext, angles, thumbIndexDist);

      if (isIndexPointPose) {
        tState.indexPointLostSince = 0;
      } else {
        if (tState.indexPointLostSince === 0) tState.indexPointLostSince = now;
        if (now - tState.indexPointLostSince > 240) {
          tState.indexPointTriggered = false;
        }
      }

      if (isIndexPointPose && !tState.indexPointTriggered) {
        indexPointDetected = true;
        indexPointHandKey = key;
      }

      // 6. Photo Pinch Recognition (Enlarges / zooms photo on steady pinch, holds while pinched)
      const PINCH_ENTER = 0.25;
      const PINCH_EXIT = 0.40;
      const suppressPinch =
        isILoveYouPose ||
        ilyEval.confidence >= 0.45 ||
        isShakaPose ||
        isIndexPointPose ||
        (ext.index > 0.65 &&
          ext.pinky > 0.58 &&
          ext.thumb > 0.48 &&
          ext.middle < 0.48 &&
          ext.ring < 0.48 &&
          thumbIndexDist > 0.38);

      if (tState.pinchState === 'OPEN') {
        if (
          thumbIndexDist < PINCH_ENTER &&
          !isFistPose &&
          !circleResult.isClockwiseCircle &&
          !suppressPinch
        ) {
          tState.pinchState = tState.pinchEdgeTriggered ? 'LOCKED_AFTER_TRIGGER' : 'PINCHING';
          tState.pinchStartTime = now;
          tState.holdVelocities = [];
        }
      } else {
        if (thumbIndexDist > PINCH_EXIT) {
          tState.pinchState = 'OPEN';
          tState.pinchEdgeTriggered = false;
          tState.holdVelocities = [];
        } else if (tState.pinchState === 'PINCHING') {
          tState.holdVelocities.push(tState.smoothedTipVelocity);
          if (tState.holdVelocities.length > 24) tState.holdVelocities.shift();
        }
      }

      if (tState.pinchState === 'LOCKED_AFTER_TRIGGER' || (tState.pinchState === 'PINCHING' && tState.pinchEdgeTriggered)) {
        photoPinchHeld = true;
      }

      const pinchDurationMs =
        tState.pinchState === 'PINCHING' || tState.pinchState === 'LOCKED_AFTER_TRIGGER'
          ? now - tState.pinchStartTime
          : 0;

      const avgHoldSpeed =
        tState.holdVelocities.length > 0
          ? tState.holdVelocities.reduce((a, b) => a + b, 0) / tState.holdVelocities.length
          : tState.smoothedTipVelocity;

      const isStablePhotoPinchEnter =
        tState.pinchState === 'PINCHING' &&
        !tState.pinchEdgeTriggered &&
        pinchDurationMs >= 220 &&
        avgHoldSpeed < 0.65 &&
        !suppressPinch;

      if (isStablePhotoPinchEnter) {
        photoPinchCandidate = true;
        photoPinchHandKey = key;
      }

      if (isVSignPose) vSignDetected = true;
      if (isOpenPalmPose) openPalmDetected = true;
      if (isFistPose) fistDetected = true;

      handMetricsList.push({
        handIndex: i,
        handedness: label,
        palmSize,
        extensions: ext,
        jointAngles: angles,
        thumbIndexDistance: thumbIndexDist,
        pinchState: tState.pinchState,
        pinchDurationMs,
        tipVelocity: tState.smoothedTipVelocity,
        circularDirection: circleResult.direction,
        circularSweepRad: circleResult.sweepRad,
        iLoveYouConfidence: ilyEval.confidence,
        isILoveYouPose,
        isIndexPointPose,
        isShakaPose,
        isOpenPalmPose,
        isFistPose,
        isVSignPose,
      });
    }

    for (const k of this.handStates.keys()) {
      if (!activeKeys.has(k)) this.handStates.delete(k);
    }

    // 6. Two-hand gesture (Heart -> Gifts)
    let twoHandHeartDetected = false;

    if (rawHands.length === 2 && rawHands[0]?.length >= 21 && rawHands[1]?.length >= 21) {
      const hA = rawHands[0];
      const hB = rawHands[1];
      const avgPalm = Math.max(0.04, (perHandPalms[0] + perHandPalms[1]) * 0.5);

      const wristDist = dist2D(hA[0], hB[0]) / avgPalm;
      const indexTipsDist = dist2D(hA[8], hB[8]) / avgPalm;
      const middleTipsDist = dist2D(hA[12], hB[12]) / avgPalm;
      const thumbTipsDist = dist2D(hA[4], hB[4]) / avgPalm;
      const avgIndexY = (hA[8].y + hB[8].y) * 0.5;
      const avgThumbY = (hA[4].y + hB[4].y) * 0.5;

      const topCurveClose = Math.min(indexTipsDist, middleTipsDist) < 0.92;
      const bottomTipClose = thumbTipsDist < 0.88;
      const uprightHeartOrientation = avgThumbY > avgIndexY + 0.12 * avgPalm;
      const validSpan = wristDist > 0.55 && wristDist < 3.8;

      if (topCurveClose && bottomTipClose && uprightHeartOrientation && validSpan) {
        twoHandHeartDetected = true;
      }
    }

    // 7. Priority & mutual exclusion resolution
    let candidate: GestureId = 'NONE';
    let requiredFrames = 6;
    let statusReason = handCount === 0 ? 'No hands detected' : 'Tracking hand pose';
    let blockedReason: string | null = null;

    if (lifecycleState === 'INITIAL') {
      if (circleCandidateDetected) {
        candidate = 'CLOCKWISE_CIRCLE';
        requiredFrames = 1;
        statusReason = 'Clockwise circle verified';
      } else if (handCount > 0) {
        statusReason = 'Draw a circle with your index finger to grow the tree';
      }
    } else if (lifecycleState === 'TREE_GROWTH') {
      candidate = 'NONE';
      statusReason = 'Tree growth animation in progress';
      blockedReason = 'Locked during initial tree growth';
    } else {
      if (twoHandHeartDetected) {
        candidate = 'TWO_HAND_HEART';
        requiredFrames = 8;
        statusReason = 'Both hands forming a heart';
      } else if (iLoveYouDetected) {
        candidate = 'I_LOVE_YOU';
        requiredFrames = 7;
        statusReason = 'I LOVE YOU 🤟 verified';
      } else if (shakaDetected) {
        candidate = 'SHAKA_SIGN';
        requiredFrames = 6;
        statusReason = 'Shaka 🤙 verified — activating golden ribbon mode';
      } else if (indexPointDetected) {
        candidate = 'INDEX_POINT';
        requiredFrames = 6;
        statusReason = 'Index finger up ☝️ — triggering snowfall';
      } else if (photoPinchCandidate) {
        candidate = 'PHOTO_PINCH';
        requiredFrames = 2;
        statusReason = 'Thumb-index pinch — enlarging Polaroid photo';
      } else if (vSignDetected) {
        candidate = 'V_SIGN';
        requiredFrames = 8;
        statusReason = 'V-sign pose detected';
      } else if (openPalmDetected && lifecycleState === 'FORMED') {
        candidate = 'OPEN_PALM';
        requiredFrames = 8;
        statusReason = 'Open palm spread detected';
      } else if (fistDetected && lifecycleState === 'CHAOS') {
        candidate = 'FIST';
        requiredFrames = 8;
        statusReason = 'Closed fist detected';
      } else if (handMetricsList[0]?.isILoveYouPose) {
        statusReason = 'Holding I LOVE YOU 🤟 (return to neutral before next fireworks)';
        blockedReason = 'Hold-lock active until returning to neutral';
      } else if (handMetricsList[0]?.isShakaPose) {
        statusReason = 'Ribbon Mode armed — move hand over tree silhouette to wrap ribbon';
      } else if (handMetricsList[0]?.isIndexPointPose) {
        statusReason = 'Holding Index Finger ☝️ (lower hand before next snow wave)';
      } else if (photoPinchHeld) {
        statusReason = 'Holding Pinch — Polaroid enlarged (release to tuck back)';
      } else if (openPalmDetected && lifecycleState === 'CHAOS') {
        statusReason = 'Tree already in CHAOS — make a fist to reform';
      } else if (fistDetected && lifecycleState === 'FORMED') {
        statusReason = 'Tree already FORMED — open palm for Chaos';
      }
    }

    // 8. Temporal confirmation & cooldown gating
    if (candidate !== 'NONE' && candidate === this.candidateGesture) {
      this.candidateFrames++;
    } else {
      this.candidateGesture = candidate;
      this.candidateFrames = candidate !== 'NONE' ? 1 : 0;
    }

    const confirmationProgress =
      candidate === 'NONE' ? 0 : Math.min(1, this.candidateFrames / requiredFrames);

    let triggeredGesture: GestureId = 'NONE';
    const cooldownMs: Record<Exclude<GestureId, 'NONE'>, number> = {
      CLOCKWISE_CIRCLE: 4000,
      V_SIGN: 2600,
      INDEX_POINT: 1800,
      OPEN_PALM: 1400,
      FIST: 1400,
      I_LOVE_YOU: 2000,
      SHAKA_SIGN: 1800,
      TWO_HAND_HEART: 2800,
      PHOTO_PINCH: 450,
    };

    const isGloballyLocked =
      now < this.activeAnimationLockUntil || now - this.lastGlobalTriggerTime < 300;

    if (candidate !== 'NONE' && confirmationProgress >= 1) {
      if (isGloballyLocked) {
        blockedReason = 'Global trigger cooldown / animation lock';
      } else {
        const nextAllowed = this.cooldowns[candidate] ?? 0;
        if (now >= nextAllowed) {
          triggeredGesture = candidate;
          this.cooldowns[candidate] = now + cooldownMs[candidate];
          this.lastGlobalTriggerTime = now;

          if (candidate === 'PHOTO_PINCH' && photoPinchHandKey) {
            const hs = this.handStates.get(photoPinchHandKey);
            if (hs) {
              hs.pinchEdgeTriggered = true;
              hs.pinchState = 'LOCKED_AFTER_TRIGGER';
              photoPinchHeld = true;
            }
          }
          if (candidate === 'I_LOVE_YOU' && iLoveYouHandKey) {
            const hs = this.handStates.get(iLoveYouHandKey);
            if (hs) hs.iLoveYouTriggered = true;
          }
          if (candidate === 'INDEX_POINT' && indexPointHandKey) {
            const hs = this.handStates.get(indexPointHandKey);
            if (hs) hs.indexPointTriggered = true;
          }
          if (candidate === 'SHAKA_SIGN' && shakaHandKey) {
            const hs = this.handStates.get(shakaHandKey);
            if (hs) hs.shakaTriggered = true;
          }
          if (candidate === 'CLOCKWISE_CIRCLE') {
            for (const hs of this.handStates.values()) {
              hs.trajectory = [];
            }
          }
          this.candidateFrames = 0;
        } else {
          blockedReason = `Cooldown active for ${candidate} (${Math.ceil((nextAllowed - now) / 100) / 10}s)`;
          statusReason = blockedReason;
        }
      }
    }

    const bestIlyConf = handMetricsList.reduce(
      (max, h) => Math.max(max, h.iLoveYouConfidence),
      0
    );
    const confidence =
      candidate === 'I_LOVE_YOU'
        ? Math.max(bestIlyConf, confirmationProgress)
        : candidate === 'NONE'
          ? 0
          : Math.min(1, 0.45 + confirmationProgress * 0.55);

    const debug: GestureDebugSnapshot = {
      handCount,
      recognizedGesture: triggeredGesture !== 'NONE' ? triggeredGesture : candidate,
      candidateGesture: candidate,
      confidence,
      confirmationProgress,
      interactionState: lifecycleState,
      ribbonState: this.currentRibbonState,
      blockedReason,
      hands: handMetricsList,
      statusReason,
    };

    return {
      triggeredGesture,
      activePose: candidate,
      primaryHand,
      photoPinchHeld,
      debug,
    };
  }
}
