import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface SnowfallEffectProps {
  activeUntil: number; // performance.now() timestamp
  intensity: number; // 1..2.2
}

interface FlakeMeta {
  x: number;
  y: number;
  z: number;
  speedY: number;
  driftPhase: number;
  driftAmp: number;
  driftFreq: number;
}

export function SnowfallEffect({ activeUntil, intensity }: SnowfallEffectProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const materialRef = useRef<THREE.PointsMaterial>(null);
  const count = 1350;

  const { geometry, flakes } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const list: FlakeMeta[] = [];

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 28;
      const y = Math.random() * 18;
      const z = (Math.random() - 0.5) * 24;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      list.push({
        x,
        y,
        z,
        speedY: 1.15 + Math.random() * 1.9,
        driftPhase: Math.random() * Math.PI * 2,
        driftAmp: 0.35 + Math.random() * 0.75,
        driftFreq: 0.6 + Math.random() * 1.1,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geo, flakes: list };
  }, []);

  const flakeTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.35, 'rgba(245, 248, 255, 0.75)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      flakeTexture.dispose();
    };
  }, [geometry, flakeTexture]);

  useFrame((state, delta) => {
    const mat = materialRef.current;
    const pts = pointsRef.current;
    if (!mat || !pts) return;

    const remainingMs = activeUntil - performance.now();
    const targetOpacity =
      remainingMs > 0 ? Math.min(0.92, 0.75 * Math.min(1, remainingMs / 1800)) : 0;

    mat.opacity = THREE.MathUtils.damp(mat.opacity, targetOpacity, 3.5, delta);
    pts.visible = mat.opacity > 0.015;
    if (!pts.visible) return;

    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const t = state.clock.elapsedTime;
    const clampedDelta = Math.min(0.05, delta);
    const speedScale = 0.85 + (intensity - 1) * 0.45;

    for (let i = 0; i < count; i++) {
      const f = flakes[i];
      f.y -= f.speedY * speedScale * clampedDelta;
      if (f.y < 0.05) {
        f.y = 17.5 + Math.random() * 1.5;
        f.x = (Math.random() - 0.5) * 28;
        f.z = (Math.random() - 0.5) * 24;
      }

      const xOffset = Math.sin(t * f.driftFreq + f.driftPhase) * f.driftAmp;
      const zOffset = Math.cos(t * f.driftFreq * 0.8 + f.driftPhase) * f.driftAmp * 0.6;

      arr[i * 3] = f.x + xOffset;
      arr[i * 3 + 1] = f.y;
      arr[i * 3 + 2] = f.z + zOffset;
    }

    posAttr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={geometry} visible={false} frustumCulled={false}>
      <pointsMaterial
        ref={materialRef}
        map={flakeTexture}
        color="#F8FAFF"
        size={0.22}
        transparent
        opacity={0}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}
