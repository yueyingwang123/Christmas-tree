import * as THREE from 'three';

export interface BranchInstanceData {
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
  targetScale: THREE.Vector3;
  chaosPos: THREE.Vector3;
  chaosQuat: THREE.Quaternion;
  color: THREE.Color;
  heightNorm: number;
}

export interface OrnamentInstanceData {
  targetPos: THREE.Vector3;
  chaosPos: THREE.Vector3;
  scale: number;
  heightNorm: number;
  phase: number;
  speed: number;
}

export interface ButterflyData {
  targetPos: THREE.Vector3;
  targetEuler: THREE.Euler;
  chaosPos: THREE.Vector3;
  scale: number;
  heightNorm: number;
  phase: number;
}

export interface TreeBlueprint {
  branches: BranchInstanceData[];
  fairyLights: OrnamentInstanceData[];
  goldBaubles: OrnamentInstanceData[];
  burgundyBaubles: OrnamentInstanceData[];
  champagneFinials: OrnamentInstanceData[];
  butterflies: ButterflyData[];
  particleCount: number;
  particleTargetPos: Float32Array;
  particleChaosPos: Float32Array;
  particleColors: Float32Array;
  particleSizes: Float32Array;
  particleSeeds: Float32Array;
  particleHeightNorm: Float32Array;
}

function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function treeRadiusAtHeight(hNorm: number): number {
  // Natural full-skirted fir silhouette tapering gracefully to a crisp peak
  const baseRadius = 3.72;
  return baseRadius * Math.pow(1 - hNorm * 0.945, 0.90);
}

export function generateTreeBlueprint(): TreeBlueprint {
  const rand = createSeededRandom(20261225);
  const treeBaseY = 0.82;
  const treeHeight = 8.85;

  // 1. Dense Layered Evergreen Fir Boughs (28 overlapping tiers: deep interior + mid + outer tips)
  const branches: BranchInstanceData[] = [];
  const innerPinePalette = [
    new THREE.Color('#3B664A'),
    new THREE.Color('#447254'),
    new THREE.Color('#4C7B5C'),
  ];
  const midEmeraldPalette = [
    new THREE.Color('#6A9E78'),
    new THREE.Color('#74AA82'),
    new THREE.Color('#7EB58C'),
  ];
  const outerEmeraldPalette = [
    new THREE.Color('#8CC499'),
    new THREE.Color('#97CF9E'),
    new THREE.Color('#A2D8AC'),
    new THREE.Color('#81B88D'),
  ];

  const tiers = 28;
  const dummy = new THREE.Object3D();

  for (let t = 0; t < tiers; t++) {
    const hNorm = t / (tiers - 1);
    const y = treeBaseY + hNorm * (treeHeight - 0.36);
    const maxR = treeRadiusAtHeight(hNorm);

    // Inner depth boughs (shadowed pine core filling interior silhouette)
    const innerCount = Math.max(5, Math.round(20 * (1 - hNorm * 0.72)));
    for (let i = 0; i < innerCount; i++) {
      const angle = (i / innerCount) * Math.PI * 2 + t * 0.43 + (rand() - 0.5) * 0.32;
      const r = maxR * (0.14 + rand() * 0.24);
      const targetPos = new THREE.Vector3(
        Math.cos(angle) * r,
        y + (rand() - 0.5) * 0.18,
        Math.sin(angle) * r
      );

      dummy.position.copy(targetPos);
      dummy.rotation.set(0, -angle + Math.PI / 2, 0);
      dummy.rotateX(0.28 + hNorm * -0.15 + (rand() - 0.5) * 0.16);
      dummy.rotateZ((rand() - 0.5) * 0.28);
      const targetQuat = dummy.quaternion.clone();

      const lengthScale = (0.48 + (1 - hNorm) * 0.62) * (0.86 + rand() * 0.28);
      const widthScale = (0.64 + (1 - hNorm) * 0.52) * (0.85 + rand() * 0.26);
      const targetScale = new THREE.Vector3(widthScale, widthScale * 0.9, lengthScale);

      const cTheta = rand() * Math.PI * 2;
      const cPhi = Math.acos(2 * rand() - 1);
      const cR = 3.8 + rand() * 6.4;
      const chaosPos = new THREE.Vector3(
        cR * Math.sin(cPhi) * Math.cos(cTheta),
        5.0 + cR * Math.cos(cPhi) * 0.65,
        cR * Math.sin(cPhi) * Math.sin(cTheta)
      );
      const chaosQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2)
      );

      const color = innerPinePalette[Math.floor(rand() * innerPinePalette.length)].clone();
      color.offsetHSL((rand() - 0.5) * 0.015, (rand() - 0.5) * 0.04, (rand() - 0.5) * 0.04);

      branches.push({
        targetPos,
        targetQuat,
        targetScale,
        chaosPos,
        chaosQuat,
        color,
        heightNorm: hNorm,
      });
    }

    // Mid + Outer layered evergreen needle sprays
    const outerCount = Math.max(8, Math.round(42 * (1 - hNorm * 0.72)));
    for (let i = 0; i < outerCount; i++) {
      const isOuterTip = i % 2 === 0;
      const angle = (i / outerCount) * Math.PI * 2 + (t % 2) * 0.24 + (rand() - 0.5) * 0.25;
      const radialFrac = isOuterTip ? 0.50 + rand() * 0.42 : 0.30 + rand() * 0.34;
      const r = maxR * radialFrac;

      const x = Math.cos(angle) * r * 0.56;
      const z = Math.sin(angle) * r * 0.56;
      const targetPos = new THREE.Vector3(x, y + (rand() - 0.5) * 0.22, z);

      dummy.position.copy(targetPos);
      dummy.rotation.set(0, -angle + Math.PI / 2, 0);
      dummy.rotateX((isOuterTip ? 0.44 : 0.34) + hNorm * -0.22 + (rand() - 0.5) * 0.2);
      dummy.rotateZ((rand() - 0.5) * 0.28);
      const targetQuat = dummy.quaternion.clone();

      const lengthScale = (0.58 + (1 - hNorm) * 0.88) * (0.82 + rand() * 0.34);
      const widthScale = (0.62 + (1 - hNorm) * 0.58) * (0.82 + rand() * 0.30);
      const targetScale = new THREE.Vector3(widthScale, widthScale * 0.88, lengthScale);

      const cTheta = rand() * Math.PI * 2;
      const cPhi = Math.acos(2 * rand() - 1);
      const cR = 4.2 + rand() * 6.8;
      const chaosPos = new THREE.Vector3(
        cR * Math.sin(cPhi) * Math.cos(cTheta),
        5.0 + cR * Math.cos(cPhi) * 0.65,
        cR * Math.sin(cPhi) * Math.sin(cTheta)
      );

      const chaosQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2)
      );

      const palette = isOuterTip ? outerEmeraldPalette : midEmeraldPalette;
      const color = palette[Math.floor(rand() * palette.length)].clone();
      color.offsetHSL((rand() - 0.5) * 0.02, (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.05);

      branches.push({
        targetPos,
        targetQuat,
        targetScale,
        chaosPos,
        chaosQuat,
        color,
        heightNorm: hNorm,
      });
    }
  }

  const placeOnTreeSurface = (
    hMin: number,
    hMax: number,
    inset = 0.94
  ): { pos: THREE.Vector3; hNorm: number; angle: number } => {
    const hNorm = hMin + Math.pow(rand(), 0.88) * (hMax - hMin);
    const y = treeBaseY + hNorm * (treeHeight - 0.35);
    const angle = rand() * Math.PI * 2;
    const r = treeRadiusAtHeight(hNorm) * (inset + (rand() - 0.5) * 0.13);
    return {
      pos: new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r),
      hNorm,
      angle,
    };
  };

  const makeChaosVec = (minR = 3.5, maxR = 10.5): THREE.Vector3 => {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = minR + rand() * (maxR - minR);
    return new THREE.Vector3(
      r * Math.sin(phi) * Math.cos(theta),
      5.0 + r * Math.cos(phi) * 0.72,
      r * Math.sin(phi) * Math.sin(theta)
    );
  };

  // 2. Crisp Starry Warm-Gold Fairy Pinpoints (880 tiny lights nestled across outer needles)
  const fairyLights: OrnamentInstanceData[] = [];
  for (let i = 0; i < 880; i++) {
    let pos: THREE.Vector3;
    let hNorm: number;
    if (i < 600) {
      const strandFrac = i / 600;
      hNorm = 0.025 + strandFrac * 0.945;
      const angle = strandFrac * Math.PI * 2 * 14.5 + (rand() - 0.5) * 0.45;
      const drapeSag = Math.sin(angle * 3.0) * 0.085;
      const y = treeBaseY + hNorm * (treeHeight - 0.36) + drapeSag;
      const r = treeRadiusAtHeight(hNorm) * (0.91 + (rand() - 0.5) * 0.14);
      pos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
    } else {
      const pocket = placeOnTreeSurface(0.04, 0.96, 0.80);
      pos = pocket.pos;
      hNorm = pocket.hNorm;
    }

    fairyLights.push({
      targetPos: pos,
      chaosPos: makeChaosVec(3.0, 10.8),
      scale: 0.028 + rand() * 0.024,
      heightNorm: hNorm,
      phase: rand() * Math.PI * 2,
      speed: 1.4 + rand() * 2.8,
    });
  }

  // 3. Metallic Gold Baubles (124 with varied sizes)
  const goldBaubles: OrnamentInstanceData[] = [];
  for (let i = 0; i < 124; i++) {
    const { pos, hNorm } = placeOnTreeSurface(0.05, 0.92, 0.94);
    const sizeTier = rand() < 0.30 ? 0.21 + rand() * 0.07 : 0.12 + rand() * 0.07;
    goldBaubles.push({
      targetPos: pos,
      chaosPos: makeChaosVec(3.8, 10.0),
      scale: sizeTier * (1 - hNorm * 0.38),
      heightNorm: hNorm,
      phase: rand() * Math.PI * 2,
      speed: 0.8 + rand() * 0.7,
    });
  }

  // 4. Deep Burgundy Accents (52)
  const burgundyBaubles: OrnamentInstanceData[] = [];
  for (let i = 0; i < 52; i++) {
    const { pos, hNorm } = placeOnTreeSurface(0.07, 0.90, 0.92);
    const sizeTier = rand() < 0.25 ? 0.19 + rand() * 0.06 : 0.12 + rand() * 0.06;
    burgundyBaubles.push({
      targetPos: pos,
      chaosPos: makeChaosVec(3.8, 10.0),
      scale: sizeTier * (1 - hNorm * 0.36),
      heightNorm: hNorm,
      phase: rand() * Math.PI * 2,
      speed: 0.8 + rand() * 0.7,
    });
  }

  // 5. Pearl Champagne Spheres & Finials (64)
  const champagneFinials: OrnamentInstanceData[] = [];
  for (let i = 0; i < 64; i++) {
    const { pos, hNorm } = placeOnTreeSurface(0.06, 0.92, 0.95);
    champagneFinials.push({
      targetPos: pos,
      chaosPos: makeChaosVec(3.8, 10.2),
      scale: (0.14 + rand() * 0.07) * (1 - hNorm * 0.32),
      heightNorm: hNorm,
      phase: rand() * Math.PI * 2,
      speed: 1.0 + rand() * 0.8,
    });
  }

  // 6. Delicate Translucent Luminous Butterflies (8 balanced across outer boughs)
  const butterflies: ButterflyData[] = [];
  for (let i = 0; i < 8; i++) {
    const hNorm = 0.20 + (i / 8) * 0.62;
    const angle = i * 2.39996 + 0.38;
    const r = treeRadiusAtHeight(hNorm) * 1.02;
    const y = treeBaseY + hNorm * (treeHeight - 0.55);
    const targetPos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
    const targetEuler = new THREE.Euler(
      -0.24 + (rand() - 0.5) * 0.18,
      -angle + Math.PI / 2,
      (rand() - 0.5) * 0.22
    );
    butterflies.push({
      targetPos,
      targetEuler,
      chaosPos: makeChaosVec(4.2, 9.5),
      scale: 0.32 + rand() * 0.11,
      heightNorm: hNorm,
      phase: rand() * Math.PI * 2,
    });
  }

  // 7. GPU Foliage & Golden Magic Particle Aura (4,800 particles)
  const particleCount = 4800;
  const particleTargetPos = new Float32Array(particleCount * 3);
  const particleChaosPos = new Float32Array(particleCount * 3);
  const particleColors = new Float32Array(particleCount * 3);
  const particleSizes = new Float32Array(particleCount);
  const particleSeeds = new Float32Array(particleCount);
  const particleHeightNorm = new Float32Array(particleCount);

  const cEmerald = new THREE.Color('#145E36');
  const cDeepPine = new THREE.Color('#09361E');
  const cGold = new THREE.Color('#F2CA66');
  const cChampagne = new THREE.Color('#F8E8C8');

  for (let i = 0; i < particleCount; i++) {
    const hNorm = Math.pow(rand(), 1.15);
    const y = treeBaseY + hNorm * treeHeight;
    const maxR = treeRadiusAtHeight(hNorm);
    const radialShell = 0.45 + 0.58 * Math.pow(rand(), 0.45);
    const r = maxR * radialShell;
    const theta = rand() * Math.PI * 2;

    particleTargetPos[i * 3] = Math.cos(theta) * r;
    particleTargetPos[i * 3 + 1] = y + (rand() - 0.5) * 0.26;
    particleTargetPos[i * 3 + 2] = Math.sin(theta) * r;

    const chaos = makeChaosVec(2.5, 11.2);
    particleChaosPos[i * 3] = chaos.x;
    particleChaosPos[i * 3 + 1] = chaos.y;
    particleChaosPos[i * 3 + 2] = chaos.z;

    const roll = rand();
    let col: THREE.Color;
    if (roll < 0.48) col = cEmerald;
    else if (roll < 0.70) col = cDeepPine;
    else if (roll < 0.90) col = cGold;
    else col = cChampagne;

    particleColors[i * 3] = col.r;
    particleColors[i * 3 + 1] = col.g;
    particleColors[i * 3 + 2] = col.b;

    particleSizes[i] = roll > 0.70 ? 0.14 + rand() * 0.12 : 0.10 + rand() * 0.08;
    particleSeeds[i] = rand();
    particleHeightNorm[i] = hNorm;
  }

  return {
    branches,
    fairyLights,
    goldBaubles,
    burgundyBaubles,
    champagneFinials,
    butterflies,
    particleCount,
    particleTargetPos,
    particleChaosPos,
    particleColors,
    particleSizes,
    particleSeeds,
    particleHeightNorm,
  };
}
