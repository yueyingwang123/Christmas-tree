import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface FireworksEffectProps {
  triggerToken: number; // Increments each time Gesture 6 fires
}

interface ShellState {
  active: boolean;
  phase: 'LAUNCH' | 'BURST';
  age: number;
  launchDuration: number;
  burstDuration: number;
  origin: THREE.Vector3;
  target: THREE.Vector3;
  palette: [THREE.Color, THREE.Color];
  velocities: Float32Array; // PARTICLES_PER_SHELL * 3
  sparkSeeds: Float32Array;
}

const MAX_SHELLS = 6;
const PARTICLES_PER_SHELL = 160;
const TOTAL_PARTICLES = MAX_SHELLS * PARTICLES_PER_SHELL;

const PALETTES: Array<[THREE.Color, THREE.Color]> = [
  [new THREE.Color('#FFD764'), new THREE.Color('#FAF0D7')], // Metallic Gold + Warm Ivory
  [new THREE.Color('#E6CE9A'), new THREE.Color('#FFF6E3')], // Champagne Gold + Warm White
  [new THREE.Color('#F5C542'), new THREE.Color('#B21D32')], // Gold + Burgundy Accent
];

export function FireworksEffect({ triggerToken }: FireworksEffectProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const lastHandledToken = useRef<number>(0);
  const nextShellCursor = useRef<number>(0);

  const shells = useMemo<ShellState[]>(() => {
    const arr: ShellState[] = [];
    for (let i = 0; i < MAX_SHELLS; i++) {
      arr.push({
        active: false,
        phase: 'LAUNCH',
        age: 0,
        launchDuration: 0.55,
        burstDuration: 2.3,
        origin: new THREE.Vector3(),
        target: new THREE.Vector3(),
        palette: PALETTES[i % PALETTES.length],
        velocities: new Float32Array(PARTICLES_PER_SHELL * 3),
        sparkSeeds: new Float32Array(PARTICLES_PER_SHELL),
      });
    }
    return arr;
  }, []);

  const { geometry, material } = useMemo(() => {
    const positions = new Float32Array(TOTAL_PARTICLES * 3);
    const colors = new Float32Array(TOTAL_PARTICLES * 3);
    const sizes = new Float32Array(TOTAL_PARTICLES);
    const alphas = new Float32Array(TOTAL_PARTICLES);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (340.0 / max(1.0, -mvPosition.z));
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5 || vAlpha <= 0.01) discard;
          float glow = pow(1.0 - d * 2.0, 1.7);
          gl_FragColor = vec4(vColor * (1.4 + glow * 0.8), glow * vAlpha);
        }
      `,
    });

    return { geometry: geo, material: mat };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  const spawnBurst = (delayOffset: number, sideIndex: number) => {
    const s = shells[nextShellCursor.current % MAX_SHELLS];
    nextShellCursor.current++;

    s.active = true;
    s.phase = 'LAUNCH';
    s.age = -delayOffset;
    s.launchDuration = 0.48 + Math.random() * 0.25;
    s.burstDuration = 2.2 + Math.random() * 0.55;

    const sideSpread = (sideIndex - 1) * 4.4 + (Math.random() - 0.5) * 1.8;
    const zDepth = -3.8 - Math.random() * 4.8; // Behind & around the tree
    s.origin.set(sideSpread * 0.65, 0.3, zDepth + 1.0);
    s.target.set(sideSpread, 8.2 + Math.random() * 3.8, zDepth);
    s.palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];

    // Precompute spherical & chrysanthemum burst directions
    for (let i = 0; i < PARTICLES_PER_SHELL; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const layer = i % 3 === 0 ? 1.0 : i % 3 === 1 ? 0.72 : 0.45;
      const speed = (3.4 + Math.random() * 2.8) * layer;
      s.velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      s.velocities[i * 3 + 1] = Math.cos(phi) * speed + 0.6;
      s.velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
      s.sparkSeeds[i] = Math.random();
    }
  };

  useEffect(() => {
    if (triggerToken > 0 && triggerToken !== lastHandledToken.current) {
      lastHandledToken.current = triggerToken;
      // Launch a majestic 3-salvo cascade around and behind the tree
      spawnBurst(0.0, 0);
      spawnBurst(0.18, 2);
      spawnBurst(0.38, 1);
    }
  });

  useFrame((_, delta) => {
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = geometry.attributes.aColor as THREE.BufferAttribute;
    const sizeAttr = geometry.attributes.aSize as THREE.BufferAttribute;
    const alphaAttr = geometry.attributes.aAlpha as THREE.BufferAttribute;

    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;
    const sizeArr = sizeAttr.array as Float32Array;
    const alphaArr = alphaAttr.array as Float32Array;

    const dt = Math.min(0.05, delta);
    let anyActive = false;

    for (let sIdx = 0; sIdx < MAX_SHELLS; sIdx++) {
      const s = shells[sIdx];
      const baseOffset = sIdx * PARTICLES_PER_SHELL;

      if (!s.active) {
        for (let i = 0; i < PARTICLES_PER_SHELL; i++) {
          alphaArr[baseOffset + i] = 0;
        }
        continue;
      }

      anyActive = true;
      s.age += dt;

      if (s.age < 0) {
        for (let i = 0; i < PARTICLES_PER_SHELL; i++) {
          alphaArr[baseOffset + i] = 0;
        }
        continue;
      }

      if (s.phase === 'LAUNCH') {
        const p = Math.min(1, s.age / s.launchDuration);
        const ease = 1 - Math.pow(1 - p, 2);
        const headX = THREE.MathUtils.lerp(s.origin.x, s.target.x, ease);
        const headY = THREE.MathUtils.lerp(s.origin.y, s.target.y, ease);
        const headZ = THREE.MathUtils.lerp(s.origin.z, s.target.z, ease);

        // Draw rising trail with first 28 particles
        for (let i = 0; i < PARTICLES_PER_SHELL; i++) {
          const idx = baseOffset + i;
          if (i < 28) {
            const trailT = Math.max(0, ease - i * 0.014);
            posArr[idx * 3] = THREE.MathUtils.lerp(s.origin.x, s.target.x, trailT);
            posArr[idx * 3 + 1] = THREE.MathUtils.lerp(s.origin.y, s.target.y, trailT);
            posArr[idx * 3 + 2] = THREE.MathUtils.lerp(s.origin.z, s.target.z, trailT);
            colArr[idx * 3] = 1.0;
            colArr[idx * 3 + 1] = 0.85;
            colArr[idx * 3 + 2] = 0.45;
            sizeArr[idx] = i === 0 ? 0.36 : 0.16 * (1 - i / 28);
            alphaArr[idx] = 1 - i / 28;
          } else {
            posArr[idx * 3] = headX;
            posArr[idx * 3 + 1] = headY;
            posArr[idx * 3 + 2] = headZ;
            alphaArr[idx] = 0;
          }
        }

        if (p >= 1) {
          s.phase = 'BURST';
          s.age = 0;
          for (let i = 0; i < PARTICLES_PER_SHELL; i++) {
            const idx = baseOffset + i;
            posArr[idx * 3] = s.target.x;
            posArr[idx * 3 + 1] = s.target.y;
            posArr[idx * 3 + 2] = s.target.z;
          }
        }
      } else {
        const bProg = s.age / s.burstDuration;
        if (bProg >= 1) {
          s.active = false;
          for (let i = 0; i < PARTICLES_PER_SHELL; i++) {
            alphaArr[baseOffset + i] = 0;
          }
          continue;
        }

        const drag = Math.exp(-1.55 * dt);
        const fade = Math.pow(1 - bProg, 1.4);

        for (let i = 0; i < PARTICLES_PER_SHELL; i++) {
          const idx = baseOffset + i;
          s.velocities[i * 3] *= drag;
          s.velocities[i * 3 + 1] = s.velocities[i * 3 + 1] * drag - 2.35 * dt; // Gravity
          s.velocities[i * 3 + 2] *= drag;

          posArr[idx * 3] += s.velocities[i * 3] * dt;
          posArr[idx * 3 + 1] += s.velocities[i * 3 + 1] * dt;
          posArr[idx * 3 + 2] += s.velocities[i * 3 + 2] * dt;

          const c = i % 4 === 3 ? s.palette[1] : s.palette[0];
          colArr[idx * 3] = c.r;
          colArr[idx * 3 + 1] = c.g;
          colArr[idx * 3 + 2] = c.b;

          const twinkle = 0.65 + 0.35 * Math.sin(s.age * 18 + s.sparkSeeds[i] * 30);
          sizeArr[idx] = (0.18 + s.sparkSeeds[i] * 0.16) * (1 - bProg * 0.45);
          alphaArr[idx] = fade * twinkle;
        }
      }
    }

    if (anyActive) {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }
  });

  return <points ref={pointsRef} geometry={geometry} material={material} frustumCulled={false} />;
}
