import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ActiveHandStreamPayload, TreePolaroidOrnament } from '../types/lumina';
import { treeRadiusAtHeight } from './treeData';

interface BranchPolaroidSlot {
  pos: THREE.Vector3;
  chaosPos: THREE.Vector3;
  hNorm: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  phase: number;
}

export interface ZoomedPolaroidTarget {
  instanceId: string;
  triggeredAt: number;
}

const TREE_BASE_Y = 0.82;
const TREE_HEIGHT = 8.85;

// 20 curated non-overlapping branch attachment slots (front-biased golden distribution, clear of topper star)
const BRANCH_SLOTS: BranchPolaroidSlot[] = (() => {
  const slots: BranchPolaroidSlot[] = [];
  const azimuthAngles = [
    0.34, -0.38, 0.82, -0.86, 0.14, -0.18,
    1.22, -1.24, 0.58, -0.62, 1.56, -1.58,
    0.26, -0.30, 1.02, -1.06, 2.05, -2.08,
    0.48, -0.52,
  ];
  const heightNorms = [
    0.22, 0.28, 0.35, 0.41, 0.49, 0.56,
    0.25, 0.32, 0.59, 0.65, 0.44, 0.51,
    0.16, 0.69, 0.38, 0.73, 0.36, 0.47,
    0.62, 0.76,
  ];

  for (let i = 0; i < 20; i++) {
    const hNorm = heightNorms[i];
    const angle = azimuthAngles[i];
    const y = TREE_BASE_Y + hNorm * (TREE_HEIGHT - 0.65);
    const r = treeRadiusAtHeight(hNorm) * 0.97 + 0.04;

    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;

    const chaosR = 4.4 + (i % 4) * 1.1;
    const chaosAngle = angle + (i % 2 === 0 ? 0.45 : -0.45);
    const chaosPos = new THREE.Vector3(
      Math.sin(chaosAngle) * chaosR,
      y + ((i % 3) - 1) * 0.85,
      Math.cos(chaosAngle) * chaosR
    );

    slots.push({
      pos: new THREE.Vector3(x, y, z),
      chaosPos,
      hNorm,
      rotY: angle,
      tiltX: 0.08 + (i % 3) * 0.025,
      tiltZ: (i % 2 === 0 ? 1 : -1) * (0.045 + (i % 4) * 0.015),
      phase: i * 1.17,
    });
  }
  return slots;
})();

function createCaptionTexture(caption: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FAF6EE';
    ctx.fillRect(0, 0, 640, 128);

    ctx.fillStyle = '#2B231C';
    ctx.font = 'italic 500 38px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const trimmed = caption.length > 22 ? `${caption.slice(0, 20)}…` : caption;
    ctx.fillText(trimmed, 320, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const _tempPos = new THREE.Vector3();
const _zoomPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _slotQuat = new THREE.Quaternion();
const _slotEuler = new THREE.Euler();

function BranchPolaroidOrnament3D({
  item,
  growthProgressRef,
  chaosFactorRef,
  zoomTargetRef,
  activeHandRef,
  cardMat,
  clipMat,
}: {
  item: TreePolaroidOrnament;
  growthProgressRef: React.MutableRefObject<number>;
  chaosFactorRef: React.MutableRefObject<number>;
  zoomTargetRef: React.MutableRefObject<ZoomedPolaroidTarget | null>;
  activeHandRef: React.MutableRefObject<ActiveHandStreamPayload>;
  cardMat: THREE.MeshStandardMaterial;
  clipMat: THREE.MeshStandardMaterial;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const zoomFactorRef = useRef<number>(0);
  const wasPinchHeldRef = useRef<boolean>(false);
  const [photoTexture, setPhotoTexture] = useState<THREE.Texture | null>(null);
  const { camera } = useThree();

  const slot = BRANCH_SLOTS[item.slotIndex % BRANCH_SLOTS.length];

  // Authentic slim Polaroid proportions at miniature ornament scale (~0.54 tall, zooming cleanly up to ~5.6x!)
  const rawAspect = item.aspectRatio > 0 ? THREE.MathUtils.clamp(item.aspectRatio, 0.55, 1.85) : 1.0;
  const maxPhotoW = 0.40;
  const maxPhotoH = 0.39;
  let photoW = maxPhotoW;
  let photoH = photoW / rawAspect;
  if (photoH > maxPhotoH) {
    photoH = maxPhotoH;
    photoW = photoH * rawAspect;
  }

  const borderSide = 0.036;
  const borderTop = 0.036;
  const borderBottom = 0.125;
  const cardW = photoW + borderSide * 2;
  const cardH = photoH + borderTop + borderBottom;
  const photoOffsetY = (borderBottom - borderTop) * 0.5;

  const captionTexture = useMemo(() => createCaptionTexture(item.caption), [item.caption]);

  useEffect(() => {
    let cancelled = false;
    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.load(
      item.url,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        loadedTex = tex;
        setPhotoTexture(tex);
      },
      undefined,
      () => {
        // Ignore broken url gracefully
      }
    );
    return () => {
      cancelled = true;
      if (loadedTex) {
        loadedTex.dispose();
        loadedTex = null;
      }
    };
  }, [item.url]);

  useEffect(() => {
    return () => {
      captionTexture.dispose();
    };
  }, [captionTexture]);

  useFrame((state, delta) => {
    const grp = groupRef.current;
    if (!grp) return;

    const dt = Math.min(0.05, delta);
    const t = state.clock.elapsedTime;
    const now = performance.now();
    const growth = growthProgressRef.current;
    const chaos = chaosFactorRef.current;
    const treeAppear = THREE.MathUtils.smoothstep(
      growth,
      slot.hNorm * 0.65,
      slot.hNorm * 0.65 + 0.25
    );
    const elapsed = Math.max(0, (now - item.spawnedAt) / 1000);
    const settleProgress = Math.min(1, elapsed / 0.75);
    const ease = 1 - Math.pow(1 - settleProgress, 3);

    // Check if this specific Polaroid is actively enlarged via Pinch gesture (or thumbnail click)
    const target = zoomTargetRef.current;
    const isSelected = target?.instanceId === item.instanceId;
    const pinchHeld = activeHandRef.current.photoPinchHeld;
    if (isSelected && pinchHeld) {
      wasPinchHeldRef.current = true;
    } else if (!isSelected) {
      wasPinchHeldRef.current = false;
    }

    const sinceTrigger = target ? now - target.triggeredAt : Infinity;
    const keepZoomed =
      treeAppear > 0.5 &&
      isSelected &&
      (pinchHeld || (!wasPinchHeldRef.current && sinceTrigger < 2600));

    zoomFactorRef.current = THREE.MathUtils.damp(
      zoomFactorRef.current,
      keepZoomed ? 1 : 0,
      keepZoomed ? 7.5 : 6.0,
      dt
    );
    const zf = zoomFactorRef.current;

    grp.visible = treeAppear > 0.015 || zf > 0.015;
    if (!grp.visible) return;

    // 1. Resting branch ornament position & orientation
    const attachSwing = Math.sin(elapsed * 4.8) * Math.exp(-elapsed * 2.5) * 0.22;
    const breezeSwayZ = Math.sin(t * 1.1 + slot.phase) * 0.022;
    const breezeSwayY = Math.cos(t * 0.8 + slot.phase) * 0.026;

    _tempPos.lerpVectors(slot.pos, slot.chaosPos, chaos);
    if (chaos > 0.02) {
      _tempPos.y += Math.sin(t * 0.9 + slot.phase) * 0.22 * chaos;
    }

    _slotEuler.set(
      slot.tiltX + attachSwing * 0.3 + chaos * 0.22,
      slot.rotY + breezeSwayY + chaos * Math.sin(t * 0.5 + slot.phase) * 0.45,
      slot.tiltZ + attachSwing + breezeSwayZ
    );
    _slotQuat.setFromEuler(_slotEuler);

    // 2. Camera-facing front-center enlarged hero pose when pinched
    if (zf > 0.005) {
      camera.getWorldDirection(_camDir);
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

      _zoomPos
        .copy(camera.position)
        .addScaledVector(_camDir, 6.4)
        .addScaledVector(_camUp, Math.sin(t * 1.3) * 0.045)
        .addScaledVector(_camRight, Math.cos(t * 0.9) * 0.035);

      grp.position.lerpVectors(_tempPos, _zoomPos, zf);
      grp.quaternion.slerpQuaternions(_slotQuat, camera.quaternion, zf);
    } else {
      grp.position.copy(_tempPos);
      grp.quaternion.copy(_slotQuat);
    }

    const baseScale = treeAppear * (0.25 + 0.75 * ease) * (1 - chaos * 0.16);
    const heroScale = 5.4;
    grp.scale.setScalar(Math.max(0.001, THREE.MathUtils.lerp(baseScale, heroScale, zf)));
    grp.renderOrder = zf > 0.25 ? 25 : 0;
  });

  return (
    <group ref={groupRef} name={`tree-polaroid-${item.instanceId}`}>
      {/* Tiny delicate gold branch clip at top edge only */}
      <mesh position={[0, cardH * 0.5 + 0.009, 0]}>
        <boxGeometry args={[0.036, 0.022, 0.018]} />
        <primitive object={clipMat} attach="material" />
      </mesh>

      {/* Clean crisp cream-white Polaroid cardstock */}
      <mesh castShadow receiveShadow material={cardMat}>
        <boxGeometry args={[cardW, cardH, 0.012]} />
      </mesh>

      {/* Crisp photograph print (undistorted aspect ratio, zero bloom wash) */}
      <mesh position={[0, photoOffsetY, 0.007]}>
        <planeGeometry args={[photoW, photoH]} />
        {photoTexture ? (
          <meshBasicMaterial map={photoTexture} color="#FFFFFF" toneMapped />
        ) : (
          <meshStandardMaterial color="#18221D" roughness={0.55} />
        )}
      </mesh>

      {/* Seamless handwritten caption strip on the classic bottom Polaroid margin */}
      <mesh position={[0, -cardH * 0.5 + borderBottom * 0.5, 0.007]}>
        <planeGeometry args={[cardW - 0.04, borderBottom - 0.024]} />
        <meshBasicMaterial map={captionTexture} color="#FAF6EE" toneMapped />
      </mesh>
    </group>
  );
}

interface PolaroidMemoriesProps {
  ornaments: TreePolaroidOrnament[];
  zoomTarget: ZoomedPolaroidTarget | null;
  activeHandRef: React.MutableRefObject<ActiveHandStreamPayload>;
  growthProgressRef: React.MutableRefObject<number>;
  chaosFactorRef: React.MutableRefObject<number>;
}

export function PolaroidMemories({
  ornaments,
  zoomTarget,
  activeHandRef,
  growthProgressRef,
  chaosFactorRef,
}: PolaroidMemoriesProps) {
  const zoomTargetRef = useRef<ZoomedPolaroidTarget | null>(zoomTarget);
  zoomTargetRef.current = zoomTarget;

  const cardMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FAF6EE',
        roughness: 0.72,
        metalness: 0.02,
      }),
    []
  );

  const clipMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#D8B24C',
        metalness: 0.88,
        roughness: 0.22,
      }),
    []
  );

  useEffect(() => {
    return () => {
      cardMat.dispose();
      clipMat.dispose();
    };
  }, [cardMat, clipMat]);

  if (ornaments.length === 0) return null;

  return (
    <group name="tree-polaroid-ornaments">
      {ornaments.map((item) => (
        <BranchPolaroidOrnament3D
          key={item.instanceId}
          item={item}
          growthProgressRef={growthProgressRef}
          chaosFactorRef={chaosFactorRef}
          zoomTargetRef={zoomTargetRef}
          activeHandRef={activeHandRef}
          cardMat={cardMat}
          clipMat={clipMat}
        />
      ))}
    </group>
  );
}
