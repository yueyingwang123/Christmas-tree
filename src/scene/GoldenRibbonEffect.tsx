import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ActiveHandStreamPayload, RibbonInteractionState } from '../types/lumina';
import { treeRadiusAtHeight } from './treeData';

interface GoldenRibbonEffectProps {
  armToken: number;
  activeHandRef: React.MutableRefObject<ActiveHandStreamPayload>;
  onRibbonStateChange: (state: RibbonInteractionState) => void;
  resetToken: number;
  chaosFactorRef: React.MutableRefObject<number>;
}

interface GeneratedSpiralRibbon {
  curve: THREE.CatmullRomCurve3;
  geometry: THREE.TubeGeometry;
  totalIndices: number;
  sTouch: number;
  startedAt: number;
  completed: boolean;
}

const TREE_BASE_Y = 0.75;
const TREE_HEIGHT = 8.9;
const MAX_RIBBON_LAYERS = 3;
const RIBBON_H_MIN = 0.08;
const RIBBON_H_MAX = 0.92;
const SPIRAL_TURNS = 5.4;
const SPIRAL_STEPS = 200;
const WRAP_DURATION_MS = 2400;

function mapHandToTreeSpace(pt: { x: number; y: number; palmSize: number }, baselinePalm: number) {
  const worldX = (pt.x - 0.5) * 9.4;
  const worldY = THREE.MathUtils.clamp((1 - pt.y) * 9.2 + 0.55, 0.95, 9.25);
  const hNorm = THREE.MathUtils.clamp((worldY - TREE_BASE_Y) / TREE_HEIGHT, 0.05, 0.94);
  const treeR = treeRadiusAtHeight(hNorm);

  const clampedX = THREE.MathUtils.clamp(worldX, -(treeR + 0.28), treeR + 0.28);
  const surfR = treeR + 0.12;
  const frontZ = Math.sqrt(Math.max(0.06, surfR * surfR - clampedX * clampedX));
  const depthPush = THREE.MathUtils.clamp((baselinePalm * 1.04 - pt.palmSize) * 14, -0.15, 1.3);
  const cursorZ = frontZ + 0.14 + Math.max(0, depthPush);
  const contactAngle = Math.atan2(frontZ, clampedX); // angle on front/sides (PI/2 = +Z front)

  return {
    worldX,
    worldY,
    cursorZ,
    hNorm,
    treeR,
    frontZ,
    depthPush,
    contactAngle,
  };
}

function buildOptimizedSpiralRibbon(
  contactHNorm: number,
  contactAngle: number,
  layerIdx: number
): GeneratedSpiralRibbon {
  const sTouch = THREE.MathUtils.clamp(
    (contactHNorm - RIBBON_H_MIN) / (RIBBON_H_MAX - RIBBON_H_MIN),
    0.05,
    0.95
  );

  // Subtle complementary offset if user adds a 2nd or 3rd ribbon arrangement
  const radiusScale = 1.04 + layerIdx * 0.022;
  const radiusBaseOffset = 0.058 + layerIdx * 0.02;
  const turns = SPIRAL_TURNS + (layerIdx % 2 === 0 ? 0 : 0.4);
  const directionSign = layerIdx % 2 === 0 ? 1 : -1;

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= SPIRAL_STEPS; i++) {
    const s = i / SPIRAL_STEPS;
    const hNorm = THREE.MathUtils.lerp(RIBBON_H_MIN, RIBBON_H_MAX, s);
    // Align spiral phase so at s = sTouch, azimuth matches the user's contactAngle!
    const theta = contactAngle + directionSign * (s - sTouch) * Math.PI * 2 * turns;
    const drape = Math.sin(theta * 3) * 0.025;
    const y = TREE_BASE_Y + hNorm * (TREE_HEIGHT - 0.35) + drape;
    const r = treeRadiusAtHeight(hNorm) * radiusScale + radiusBaseOffset;

    // Standard math: angle 0 = +X, PI/2 = +Z (matches Math.atan2(z, x))
    pts.push(new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r));
  }

  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.45);
  const geometry = new THREE.TubeGeometry(curve, 360, 0.044, 10, false);
  const totalIndices = geometry.index ? geometry.index.count : geometry.attributes.position.count;

  // Start hidden until wrap progress expands outward from sTouch
  geometry.setDrawRange(0, 0);

  return {
    curve,
    geometry,
    totalIndices,
    sTouch,
    startedAt: performance.now(),
    completed: false,
  };
}

const _pt = new THREE.Vector3();

export function GoldenRibbonEffect({
  armToken,
  activeHandRef,
  onRibbonStateChange,
  resetToken,
  chaosFactorRef,
}: GoldenRibbonEffectProps) {
  const rootGroupRef = useRef<THREE.Group>(null);
  const cursorGroupRef = useRef<THREE.Group>(null);
  const cursorRingRef = useRef<THREE.Mesh>(null);
  const sparksRef = useRef<THREE.Points>(null);

  const ribbonStateRef = useRef<RibbonInteractionState>('IDLE');
  const armedAtRef = useRef<number>(0);
  const baselinePalmRef = useRef<number>(0.14);
  const contactHoldMsRef = useRef<number>(0);
  const lastHandSeenAtRef = useRef<number>(0);
  const alreadyGeneratedForArmRef = useRef<boolean>(false);
  const lastProcessedArmTokenRef = useRef<number>(0);

  const ribbonsRef = useRef<GeneratedSpiralRibbon[]>([]);
  const ribbonMeshesRef = useRef<(THREE.Mesh | null)[]>([]);
  const smoothedCursorRef = useRef(new THREE.Vector3(0, 4.5, 3.2));

  const ribbonMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#F6D365',
        emissive: '#FFCC4A',
        emissiveIntensity: 2.05,
        metalness: 0.92,
        roughness: 0.14,
        toneMapped: false,
      }),
    []
  );

  const cursorMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFE38E',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    []
  );

  const cursorCoreMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFF4C8',
        emissive: '#FFD466',
        emissiveIntensity: 2.4,
        roughness: 0.15,
        toneMapped: false,
      }),
    []
  );

  const sparkCount = 150;
  const sparkData = useMemo(() => {
    const pos = new Float32Array(sparkCount * 3);
    const seeds = new Float32Array(sparkCount);
    for (let i = 0; i < sparkCount; i++) seeds[i] = i / sparkCount;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { geo, seeds };
  }, []);

  const syncRibbonMeshes = () => {
    for (let i = 0; i < MAX_RIBBON_LAYERS; i++) {
      const mesh = ribbonMeshesRef.current[i];
      const item = ribbonsRef.current[i];
      if (!mesh) continue;
      if (item) {
        mesh.geometry = item.geometry;
        mesh.visible = true;
      } else {
        mesh.visible = false;
      }
    }
  };

  const clearAllRibbons = () => {
    for (const r of ribbonsRef.current) {
      r.geometry.dispose();
    }
    ribbonsRef.current = [];
    syncRibbonMeshes();
  };

  // Arm Ribbon Mode on Shaka (🤙) activation (never generates ribbon by itself)
  useEffect(() => {
    if (armToken === 0 || armToken === lastProcessedArmTokenRef.current) return;
    lastProcessedArmTokenRef.current = armToken;

    const now = performance.now();
    armedAtRef.current = now;
    lastHandSeenAtRef.current = now;
    contactHoldMsRef.current = 0;
    alreadyGeneratedForArmRef.current = false;
    baselinePalmRef.current = activeHandRef.current.primaryHand?.palmSize ?? 0.14;

    if (ribbonStateRef.current !== 'RIBBON_WRAPPING') {
      ribbonStateRef.current = 'RIBBON_ARMED';
      onRibbonStateChange('RIBBON_ARMED');
    }
  }, [armToken, activeHandRef, onRibbonStateChange]);

  // Clear everything on experience Reset
  useEffect(() => {
    clearAllRibbons();
    contactHoldMsRef.current = 0;
    alreadyGeneratedForArmRef.current = false;
    lastProcessedArmTokenRef.current = 0;
    if (ribbonStateRef.current !== 'IDLE') {
      ribbonStateRef.current = 'IDLE';
      onRibbonStateChange('IDLE');
    }
  }, [resetToken, onRibbonStateChange]);

  useEffect(() => {
    return () => {
      ribbonMat.dispose();
      cursorMat.dispose();
      cursorCoreMat.dispose();
      sparkData.geo.dispose();
      clearAllRibbons();
    };
  }, [ribbonMat, cursorMat, cursorCoreMat, sparkData]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const chaos = chaosFactorRef.current;

    let nextState = ribbonStateRef.current;
    const activePayload = activeHandRef.current;

    // 1. When ARMED, track hand in tree-relative 3D space and wait for intentional tree contact
    if (nextState === 'RIBBON_ARMED') {
      if (activePayload.primaryHand) {
        lastHandSeenAtRef.current = now;
        const mapped = mapHandToTreeSpace(activePayload.primaryHand, baselinePalmRef.current);

        smoothedCursorRef.current.x = THREE.MathUtils.damp(smoothedCursorRef.current.x, mapped.worldX, 12, dt);
        smoothedCursorRef.current.y = THREE.MathUtils.damp(smoothedCursorRef.current.y, mapped.worldY, 12, dt);
        smoothedCursorRef.current.z = THREE.MathUtils.damp(smoothedCursorRef.current.z, mapped.cursorZ, 12, dt);

        if (cursorGroupRef.current) {
          cursorGroupRef.current.visible = chaos < 0.6;
          cursorGroupRef.current.position.copy(smoothedCursorRef.current);
          cursorGroupRef.current.lookAt(0, smoothedCursorRef.current.y, 0);
        }

        const sinceArmed = now - armedAtRef.current;
        const overTreeSilhouette =
          Math.abs(mapped.worldX) <= mapped.treeR + 0.42 &&
          mapped.hNorm >= 0.05 &&
          mapped.hNorm <= 0.92;
        const intentionalProximity =
          activePayload.primaryHand.palmSize >= baselinePalmRef.current * 1.05 ||
          activePayload.primaryHand.palmSize >= 0.132 ||
          mapped.depthPush <= 0.42;
        const calmControlledApproach = activePayload.primaryHand.velocity < 1.65;

        if (
          !alreadyGeneratedForArmRef.current &&
          sinceArmed >= 420 &&
          chaos < 0.5 &&
          overTreeSilhouette &&
          intentionalProximity &&
          calmControlledApproach
        ) {
          contactHoldMsRef.current += dt * 1000;
        } else {
          contactHoldMsRef.current = Math.max(0, contactHoldMsRef.current - dt * 650);
        }

        const contactProgress = Math.min(1, contactHoldMsRef.current / 320);
        if (cursorRingRef.current) {
          const pulse = 1 + 0.12 * Math.sin(t * 6);
          cursorRingRef.current.scale.setScalar(
            overTreeSilhouette ? (1.15 - contactProgress * 0.45) * pulse : 1.15 * pulse
          );
        }
        cursorMat.opacity = overTreeSilhouette ? 0.65 + contactProgress * 0.35 : 0.35;

        // Intentional hand-to-tree contact confirmed!
        if (contactHoldMsRef.current >= 320 && !alreadyGeneratedForArmRef.current) {
          alreadyGeneratedForArmRef.current = true;
          if (ribbonsRef.current.length >= MAX_RIBBON_LAYERS) {
            const oldest = ribbonsRef.current.shift();
            if (oldest) oldest.geometry.dispose();
          }
          const layerIdx = ribbonsRef.current.length;
          const newRibbon = buildOptimizedSpiralRibbon(
            mapped.hNorm,
            mapped.contactAngle,
            layerIdx
          );
          ribbonsRef.current.push(newRibbon);
          syncRibbonMeshes();
          if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
          nextState = 'RIBBON_WRAPPING';
        }
      } else {
        if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
        contactHoldMsRef.current = 0;
        if (now - lastHandSeenAtRef.current > 3000) {
          nextState = ribbonsRef.current.length > 0 ? 'RIBBON_ATTACHED' : 'IDLE';
        }
      }
    } else if (cursorGroupRef.current) {
      cursorGroupRef.current.visible = false;
    }

    // 2. Smooth wrapping animation for active ribbons
    let anyWrapping = false;
    for (let i = 0; i < ribbonsRef.current.length; i++) {
      const rb = ribbonsRef.current[i];
      if (!rb.completed) {
        const rawProgress = Math.min(1, (now - rb.startedAt) / WRAP_DURATION_MS);
        const ease = 1 - Math.pow(1 - rawProgress, 2.4);

        const sStart = THREE.MathUtils.lerp(rb.sTouch, 0, ease);
        const sEnd = THREE.MathUtils.lerp(rb.sTouch, 1, ease);

        const startTri = Math.floor((rb.totalIndices * sStart) / 60) * 60;
        const endTri = Math.ceil((rb.totalIndices * sEnd) / 60) * 60;
        const countTri = Math.max(0, Math.min(rb.totalIndices - startTri, endTri - startTri));

        rb.geometry.setDrawRange(startTri, countTri);

        if (rawProgress >= 1) {
          rb.completed = true;
          rb.geometry.setDrawRange(0, rb.totalIndices);
        } else {
          anyWrapping = true;
        }
      }
    }

    if (nextState === 'RIBBON_WRAPPING' && !anyWrapping) {
      nextState = 'RIBBON_ATTACHED';
    }

    if (nextState !== ribbonStateRef.current) {
      ribbonStateRef.current = nextState;
      onRibbonStateChange(nextState);
    }

    // 3. Visibility, emissive shimmer, and flowing golden particles along attached spirals
    const showRibbons = ribbonsRef.current.length > 0 && chaos < 0.75;
    if (rootGroupRef.current) {
      rootGroupRef.current.visible = true;
    }
    for (let i = 0; i < MAX_RIBBON_LAYERS; i++) {
      const m = ribbonMeshesRef.current[i];
      if (m) m.visible = Boolean(ribbonsRef.current[i]) && chaos < 0.75;
    }

    ribbonMat.emissiveIntensity =
      (1.8 + 0.38 * Math.sin(t * 2.4)) * (1 - chaos * 0.85);

    if (sparksRef.current) {
      if (!showRibbons) {
        sparksRef.current.visible = false;
      } else {
        sparksRef.current.visible = true;
        const attr = sparkData.geo.attributes.position as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const countRibbons = ribbonsRef.current.length;

        for (let i = 0; i < sparkCount; i++) {
          const rb = ribbonsRef.current[i % countRibbons];
          const rawP = rb.completed ? 1 : Math.min(1, (now - rb.startedAt) / WRAP_DURATION_MS);
          const ease = 1 - Math.pow(1 - rawP, 2.4);
          const sMin = THREE.MathUtils.lerp(rb.sTouch, 0, ease);
          const sMax = THREE.MathUtils.lerp(rb.sTouch, 1, ease);
          const span = Math.max(0.02, sMax - sMin);
          const u = sMin + ((sparkData.seeds[i] + t * 0.08) % 1) * span;
          rb.curve.getPointAt(THREE.MathUtils.clamp(u, 0.002, 0.998), _pt);

          arr[i * 3] = _pt.x + Math.sin(t * 3 + i) * 0.055;
          arr[i * 3 + 1] = _pt.y + Math.cos(t * 2.7 + i) * 0.055;
          arr[i * 3 + 2] = _pt.z + Math.sin(t * 2.9 + i * 2) * 0.055;
        }
        attr.needsUpdate = true;
      }
    }
  });

  const slots = useMemo(() => Array.from({ length: MAX_RIBBON_LAYERS }, (_, i) => i), []);

  return (
    <group ref={rootGroupRef} name="golden-light-ribbon">
      {/* Subtle golden proximity indicator while Shaka Ribbon Mode is armed */}
      <group ref={cursorGroupRef} visible={false}>
        <mesh>
          <sphereGeometry args={[0.11, 14, 14]} />
          <primitive object={cursorCoreMat} attach="material" />
        </mesh>
        <mesh ref={cursorRingRef}>
          <ringGeometry args={[0.24, 0.30, 32]} />
          <primitive object={cursorMat} attach="material" />
        </mesh>
      </group>

      {/* Automatically designed & smoothly animated conical golden spirals */}
      {slots.map((idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            ribbonMeshesRef.current[idx] = el;
          }}
          visible={false}
          material={ribbonMat}
          frustumCulled={false}
        />
      ))}

      <points ref={sparksRef} geometry={sparkData.geo} visible={false} frustumCulled={false}>
        <pointsMaterial
          color="#FFE79E"
          size={0.135}
          transparent
          opacity={0.92}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
