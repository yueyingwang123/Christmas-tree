import type { FingerExtensions, FingerJointAngles, NormalizedLandmark } from './types';

export function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export function dist3D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z - b.z) * 0.65; // MediaPipe Z is scaled relative to wrist
  return Math.hypot(dx, dy, dz);
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function angleBetweenJoints(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark
): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = (a.z - b.z) * 0.5;

  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = (c.z - b.z) * 0.5;

  const mag1 = Math.hypot(v1x, v1y, v1z);
  const mag2 = Math.hypot(v2x, v2y, v2z);
  if (mag1 < 1e-6 || mag2 < 1e-6) return 0;

  const dot = (v1x * v2x + v1y * v2y + v1z * v2z) / (mag1 * mag2);
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}

export function computePalmSize(lm: NormalizedLandmark[]): number {
  const wristToMiddleMcp = dist3D(lm[0], lm[9]);
  const indexToPinkyMcp = dist3D(lm[5], lm[17]);
  const wristToIndexMcp = dist3D(lm[0], lm[5]);
  return Math.max(0.03, (wristToMiddleMcp + indexToPinkyMcp + wristToIndexMcp) / 3);
}

export function computeFingerExtension(
  lm: NormalizedLandmark[],
  mcpIdx: number,
  pipIdx: number,
  dipIdx: number,
  tipIdx: number,
  palmSize: number
): number {
  const pipAngle = angleBetweenJoints(lm[mcpIdx], lm[pipIdx], lm[dipIdx]);
  const dipAngle = angleBetweenJoints(lm[pipIdx], lm[dipIdx], lm[tipIdx]);
  const angleScore = clamp01(((pipAngle + dipAngle) * 0.5 - 1.15) / (Math.PI - 1.25));

  const tipToWrist = dist3D(lm[0], lm[tipIdx]);
  const pipToWrist = dist3D(lm[0], lm[pipIdx]);
  const reachRatio = (tipToWrist - pipToWrist) / palmSize;
  const reachScore = clamp01((reachRatio + 0.08) / 0.65);

  return clamp01(angleScore * 0.6 + reachScore * 0.4);
}

export function computeThumbExtension(lm: NormalizedLandmark[], palmSize: number): number {
  const mcpAngle = angleBetweenJoints(lm[1], lm[2], lm[3]);
  const ipAngle = angleBetweenJoints(lm[2], lm[3], lm[4]);
  const angleScore = clamp01(((mcpAngle + ipAngle) * 0.5 - 1.75) / (Math.PI - 1.75));

  const tipToPinkyMcp = dist3D(lm[4], lm[17]) / palmSize;
  const spreadScore = clamp01((tipToPinkyMcp - 0.55) / 0.85);

  return clamp01(angleScore * 0.5 + spreadScore * 0.5);
}

export function computeAllFingerExtensions(
  lm: NormalizedLandmark[],
  palmSize: number
): FingerExtensions {
  return {
    thumb: computeThumbExtension(lm, palmSize),
    index: computeFingerExtension(lm, 5, 6, 7, 8, palmSize),
    middle: computeFingerExtension(lm, 9, 10, 11, 12, palmSize),
    ring: computeFingerExtension(lm, 13, 14, 15, 16, palmSize),
    pinky: computeFingerExtension(lm, 17, 18, 19, 20, palmSize),
  };
}

export function computeFingerJointAngles(lm: NormalizedLandmark[]): FingerJointAngles {
  const toDeg = 180 / Math.PI;
  return {
    thumbMcpDeg: angleBetweenJoints(lm[1], lm[2], lm[3]) * toDeg,
    thumbIpDeg: angleBetweenJoints(lm[2], lm[3], lm[4]) * toDeg,
    indexPipDeg: angleBetweenJoints(lm[5], lm[6], lm[7]) * toDeg,
    indexDipDeg: angleBetweenJoints(lm[6], lm[7], lm[8]) * toDeg,
    middlePipDeg: angleBetweenJoints(lm[9], lm[10], lm[11]) * toDeg,
    ringPipDeg: angleBetweenJoints(lm[13], lm[14], lm[15]) * toDeg,
    pinkyPipDeg: angleBetweenJoints(lm[17], lm[18], lm[19]) * toDeg,
  };
}

export function computeIndexMiddleSpreadDeg(lm: NormalizedLandmark[]): number {
  const v1x = lm[8].x - lm[5].x;
  const v1y = lm[8].y - lm[5].y;
  const v2x = lm[12].x - lm[9].x;
  const v2y = lm[12].y - lm[9].y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-5 || m2 < 1e-5) return 0;
  const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
  return (Math.acos(dot) * 180) / Math.PI;
}

/**
 * Signed lateral projection of (point - ref) along the palm's pinky->index axis.
 * Positive = towards thumb/index side of palm; negative/near-zero = crossed over index side.
 */
export function palmLateralDelta(
  point: NormalizedLandmark,
  ref: NormalizedLandmark,
  lm: NormalizedLandmark[],
  palmSize: number
): number {
  const ux = lm[5].x - lm[17].x;
  const uy = lm[5].y - lm[17].y;
  const mag = Math.hypot(ux, uy);
  if (mag < 1e-5) return 0;
  return ((point.x - ref.x) * (ux / mag) + (point.y - ref.y) * (uy / mag)) / palmSize;
}
