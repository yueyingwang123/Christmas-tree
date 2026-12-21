export type TreeLifecycleState = 'INITIAL' | 'TREE_GROWTH' | 'FORMED' | 'CHAOS';

export type GestureId =
  | 'NONE'
  | 'CLOCKWISE_CIRCLE'
  | 'V_SIGN'
  | 'INDEX_POINT'
  | 'OPEN_PALM'
  | 'FIST'
  | 'I_LOVE_YOU'
  | 'SHAKA_SIGN'
  | 'TWO_HAND_HEART'
  | 'PHOTO_PINCH';

export type RibbonInteractionState =
  | 'IDLE'
  | 'RIBBON_ARMED'
  | 'RIBBON_CONTACT_CONFIRMED'
  | 'RIBBON_WRAPPING'
  | 'RIBBON_ATTACHED';

export interface HandTrackerPoint {
  /** Mirrored normalized screen X in [0..1], left to right */
  x: number;
  /** Normalized screen Y in [0..1], top to bottom */
  y: number;
  /** Normalized palm size in screen units */
  palmSize: number;
  /** Normalized fingertip speed in palm-units/sec */
  velocity: number;
}

export interface ActiveHandStreamPayload {
  handCount: number;
  primaryHand: HandTrackerPoint | null;
  photoPinchHeld: boolean;
}

export interface UploadedPhoto {
  id: string;
  url: string;
  name: string;
  aspectRatio: number;
  uploadedAt: number;
}

export interface TreePolaroidOrnament {
  instanceId: string;
  photoId: string;
  url: string;
  caption: string;
  aspectRatio: number;
  slotIndex: number;
  spawnedAt: number;
}

export interface GestureNotification {
  id: number;
  gesture: GestureId;
  label: string;
  subtext?: string;
  timestamp: number;
}

export const GESTURE_LABELS: Record<Exclude<GestureId, 'NONE'>, string> = {
  CLOCKWISE_CIRCLE: 'Tree Growing ✨',
  V_SIGN: 'Snowman Created ☃',
  INDEX_POINT: 'Let It Snow ❄',
  OPEN_PALM: 'Tree Chaos ✨',
  FIST: 'Tree Reformed 🎄',
  I_LOVE_YOU: 'Fireworks! 🎆',
  SHAKA_SIGN: 'Ribbon Mode Active ✨',
  TWO_HAND_HEART: 'Christmas Gifts 🎁',
  PHOTO_PINCH: 'Photo Enlarged 📸',
};
