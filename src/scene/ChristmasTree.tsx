import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { generateTreeBlueprint } from './treeData';

interface ChristmasTreeProps {
  growthProgressRef: React.MutableRefObject<number>; // 0 (empty) -> 1 (grown)
  chaosFactorRef: React.MutableRefObject<number>; // 0 (formed) -> 1 (chaos)
}

const _obj = new THREE.Object3D();
const _vec = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();

interface BaseSkirtGiftSpec {
  pos: [number, number, number];
  rotY: number;
  size: [number, number, number];
  boxColor: string;
  ribbonColor: string;
}

const BASE_SKIRT_GIFTS: BaseSkirtGiftSpec[] = [
  { pos: [-2.45, 0.30, 2.38], rotY: 0.48, size: [0.76, 0.56, 0.72], boxColor: '#F3EDE0', ribbonColor: '#D4AF37' },
  { pos: [-1.18, 0.30, 3.12], rotY: -0.22, size: [0.64, 0.48, 0.64], boxColor: '#FAF5EB', ribbonColor: '#C59B38' },
  { pos: [0.95, 0.30, 3.16], rotY: 0.25, size: [0.70, 0.62, 0.66], boxColor: '#EAE0CC', ribbonColor: '#D4AF37' },
  { pos: [2.32, 0.30, 2.36], rotY: -0.52, size: [0.80, 0.54, 0.72], boxColor: '#F6F0E4', ribbonColor: '#B88D2E' },
  { pos: [3.22, 0.30, 0.55], rotY: 0.35, size: [0.66, 0.50, 0.72], boxColor: '#EFE6D5', ribbonColor: '#D4AF37' },
  { pos: [-3.22, 0.30, 0.65], rotY: -0.44, size: [0.68, 0.52, 0.66], boxColor: '#F4EDE0', ribbonColor: '#C59B38' },
  { pos: [-2.15, 0.30, -2.55], rotY: 0.20, size: [0.78, 0.60, 0.74], boxColor: '#EAE0CC', ribbonColor: '#D4AF37' },
  { pos: [2.05, 0.30, -2.58], rotY: -0.30, size: [0.74, 0.52, 0.74], boxColor: '#F6F0E4', ribbonColor: '#C59B38' },
];

/**
 * Generates a high-resolution alpha-masked pine-needle spray CanvasTexture so
 * each branch bough renders fine coniferous needles rather than solid plastic slabs.
 */
function createPineSprayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);

    // Subtle seeded deterministic spray drawing
    let seed = 918273;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const drawNeedleBranch = (
      x0: number,
      y0: number,
      angle: number,
      length: number,
      needleLen: number,
      density: number
    ) => {
      const x1 = x0 + Math.cos(angle) * length;
      const y1 = y0 + Math.sin(angle) * length;

      // Woody inner twig stem
      ctx.strokeStyle = '#3B2818';
      ctx.lineWidth = Math.max(2.2, length * 0.022);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      const steps = Math.round(length * density);
      for (let i = 0; i < steps; i++) {
        const u = i / Math.max(1, steps - 1);
        const bx = x0 + (x1 - x0) * u;
        const by = y0 + (y1 - y0) * u;
        const taper = 1 - u * 0.42;
        const len = needleLen * taper * (0.76 + rand() * 0.45);

        for (const side of [-1, 1]) {
          const nAng = angle + side * (0.42 + rand() * 0.56);
          const nx = bx + Math.cos(nAng) * len;
          const ny = by + Math.sin(nAng) * len;

          const shade = rand();
          if (u > 0.72 || shade > 0.72) {
            ctx.strokeStyle = '#255D3B';
          } else if (shade > 0.35) {
            ctx.strokeStyle = '#144427';
          } else {
            ctx.strokeStyle = '#0A2B17';
          }
          ctx.lineWidth = 2.0 + rand() * 1.4;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
      }
    };

    // Main central bough + angled lateral fir sub-twigs
    drawNeedleBranch(256, 502, -Math.PI / 2, 470, 74, 0.36);
    drawNeedleBranch(256, 420, -Math.PI / 2 - 0.56, 260, 58, 0.34);
    drawNeedleBranch(256, 420, -Math.PI / 2 + 0.56, 260, 58, 0.34);
    drawNeedleBranch(256, 300, -Math.PI / 2 - 0.48, 225, 50, 0.34);
    drawNeedleBranch(256, 300, -Math.PI / 2 + 0.48, 225, 50, 0.34);
    drawNeedleBranch(256, 195, -Math.PI / 2 - 0.40, 155, 42, 0.34);
    drawNeedleBranch(256, 195, -Math.PI / 2 + 0.40, 155, 42, 0.34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crossed 3-plane curved pine bough spray geometry (full 3D needle volume from all viewing angles).
 */
function createPineSprayGeometry(): THREE.BufferGeometry {
  const makeCamperedPlane = (rollAngle: number, scaleX: number, scaleZ: number) => {
    const plane = new THREE.PlaneGeometry(1.18 * scaleX, 1.68 * scaleZ, 4, 6);
    plane.translate(0, 0.84 * scaleZ, 0);
    plane.rotateX(-Math.PI / 2);

    const pos = plane.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const t = Math.max(0, -z / (1.68 * scaleZ));
      // Subtle natural evergreen branch arch + slight tip droop
      const droopY = Math.sin(t * Math.PI) * 0.08 - t * t * 0.16;
      pos.setY(i, pos.getY(i) + droopY);
    }
    plane.rotateZ(rollAngle);
    plane.computeVertexNormals();
    return plane;
  };

  const p0 = makeCamperedPlane(0, 1.0, 1.0);
  const p1 = makeCamperedPlane(0.62, 0.88, 0.96);
  const p2 = makeCamperedPlane(-0.62, 0.88, 0.96);

  const merged = mergeGeometries([p0, p1, p2], false);
  p0.dispose();
  p1.dispose();
  p2.dispose();
  return merged;
}

/**
 * Generates an ethereal veined translucent organza butterfly wing CanvasTexture.
 */
function createButterflyWingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);

    const grad = ctx.createRadialGradient(36, 128, 12, 110, 128, 185);
    grad.addColorStop(0, 'rgba(255, 246, 224, 0.88)');
    grad.addColorStop(0.45, 'rgba(255, 250, 240, 0.42)');
    grad.addColorStop(0.85, 'rgba(255, 248, 232, 0.62)');
    grad.addColorStop(1, 'rgba(255, 252, 244, 0.96)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Fine luminous organza wing veins radiating outward from body attachment
    ctx.strokeStyle = 'rgba(255, 252, 242, 0.92)';
    ctx.lineWidth = 2.6;
    const rays = [
      [12, 126, 150, 24],
      [12, 126, 220, 56],
      [12, 126, 242, 108],
      [12, 126, 200, 156],
      [12, 134, 175, 208],
      [12, 134, 105, 238],
    ];
    for (const [x0, y0, x1, y1] of rays) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) * 0.5, y0 * 0.55 + y1 * 0.45 - 12, x1, y1);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createStarGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const outerR = 0.58;
  const innerR = 0.24;
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = -Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.13,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.036,
    bevelSegments: 2,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function createButterflyWingGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.18, 0.32, 0.62, 0.48, 0.75, 0.22);
  shape.bezierCurveTo(0.8, 0.06, 0.56, -0.08, 0.35, -0.1);
  shape.bezierCurveTo(0.55, -0.22, 0.48, -0.58, 0.22, -0.56);
  shape.bezierCurveTo(0.08, -0.54, 0.02, -0.25, 0, -0.12);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 14);
  // Normalize UVs smoothly across [0..1] for the radial organza vein texture
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uvs[i * 2] = THREE.MathUtils.clamp(x / 0.8, 0, 1);
    uvs[i * 2 + 1] = THREE.MathUtils.clamp((y + 0.6) / 1.1, 0, 1);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

export function ChristmasTree({ growthProgressRef, chaosFactorRef }: ChristmasTreeProps) {
  const blueprint = useMemo(() => generateTreeBlueprint(), []);

  const branchRef = useRef<THREE.InstancedMesh>(null);
  const fairyRef = useRef<THREE.InstancedMesh>(null);
  const goldRef = useRef<THREE.InstancedMesh>(null);
  const burgundyRef = useRef<THREE.InstancedMesh>(null);
  const champagneRef = useRef<THREE.InstancedMesh>(null);
  const starGroupRef = useRef<THREE.Group>(null);
  const trunkGroupRef = useRef<THREE.Group>(null);
  const butterflyRefs = useRef<(THREE.Group | null)[]>([]);

  const pineSprayTexture = useMemo(() => createPineSprayTexture(), []);
  const wingTexture = useMemo(() => createButterflyWingTexture(), []);

  const frondGeo = useMemo(() => createPineSprayGeometry(), []);
  const sphereGeo = useMemo(() => new THREE.SphereGeometry(1, 20, 20), []);
  const bulbGeo = useMemo(() => new THREE.SphereGeometry(1, 8, 8), []);
  const starGeo = useMemo(() => createStarGeometry(), []);
  const wingGeo = useMemo(() => createButterflyWingGeometry(), []);

  const branchMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: pineSprayTexture,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0.04,
        envMapIntensity: 0.55,
      }),
    [pineSprayTexture]
  );

  const fairyMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFF6D4',
        emissive: '#FFE084',
        emissiveIntensity: 2.55,
        roughness: 0.18,
        metalness: 0.1,
        toneMapped: false,
      }),
    []
  );

  const goldMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#DDB648',
        metalness: 0.96,
        roughness: 0.12,
        clearcoat: 0.88,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.85,
      }),
    []
  );

  const burgundyMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#7E1122',
        metalness: 0.32,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.65,
      }),
    []
  );

  const champagneMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#F3E5C4',
        metalness: 0.86,
        roughness: 0.12,
        clearcoat: 0.92,
        clearcoatRoughness: 0.06,
        iridescence: 0.18,
        envMapIntensity: 1.75,
      }),
    []
  );

  const wingMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: wingTexture,
        color: '#FFFBF2',
        emissive: '#FFEAC0',
        emissiveIntensity: 0.72,
        roughness: 0.25,
        metalness: 0.08,
        transparent: true,
        opacity: 0.90,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [wingTexture]
  );

  const starMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#F6D365',
        emissive: '#FFCC48',
        emissiveIntensity: 1.9,
        metalness: 0.92,
        roughness: 0.14,
        toneMapped: false,
      }),
    []
  );

  // GPU ShaderMaterial particle system with TargetPosition + ChaosPosition + Bottom-Up Growth
  const particleGeometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(blueprint.particleTargetPos, 3));
    geo.setAttribute('aTargetPos', new THREE.BufferAttribute(blueprint.particleTargetPos, 3));
    geo.setAttribute('aChaosPos', new THREE.BufferAttribute(blueprint.particleChaosPos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(blueprint.particleColors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(blueprint.particleSizes, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(blueprint.particleSeeds, 1));
    geo.setAttribute('aHeightNorm', new THREE.BufferAttribute(blueprint.particleHeightNorm, 1));
    return geo;
  }, [blueprint]);

  const particleMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uGrowth: { value: 0 },
          uChaos: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: `
          attribute vec3 aTargetPos;
          attribute vec3 aChaosPos;
          attribute vec3 aColor;
          attribute float aSize;
          attribute float aSeed;
          attribute float aHeightNorm;

          uniform float uTime;
          uniform float uGrowth;
          uniform float uChaos;
          uniform float uPixelRatio;

          varying vec3 vColor;
          varying float vAlpha;

          void main() {
            float revealWindow = smoothstep(aHeightNorm * 0.78, aHeightNorm * 0.78 + 0.22, uGrowth);
            float swirlAngle = (1.0 - revealWindow) * 4.5 + aSeed * 6.2831;

            vec3 groundOrigin = vec3(
              cos(swirlAngle) * (1.2 + aSeed * 1.8),
              0.15 + aSeed * 0.4,
              sin(swirlAngle) * (1.2 + aSeed * 1.8)
            );

            vec3 formedPos = mix(groundOrigin, aTargetPos, revealWindow);

            vec3 drift = vec3(
              sin(uTime * (0.7 + aSeed * 0.5) + aSeed * 20.0),
              cos(uTime * (0.55 + aSeed * 0.4) + aSeed * 15.0) * 0.8,
              sin(uTime * (0.65 + aSeed * 0.45) + aSeed * 11.0)
            ) * mix(0.03, 0.42, uChaos);

            vec3 finalPos = mix(formedPos, aChaosPos, uChaos) + drift;

            float waveGlow = exp(-pow((uGrowth - aHeightNorm * 0.85) * 9.0, 2.0)) * step(0.01, uGrowth) * (1.0 - step(0.99, uGrowth));
            vec3 goldTint = vec3(1.0, 0.84, 0.36);
            vColor = mix(aColor, goldTint, clamp(waveGlow * 0.9 + uChaos * 0.48, 0.0, 1.0));

            float initialDust = step(aHeightNorm, 0.16) * 0.22 * (1.0 - step(0.02, uGrowth));
            vAlpha = max(initialDust, revealWindow * (0.55 + 0.35 * sin(uTime * 2.4 + aSeed * 40.0)));

            vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            float sizeBoost = 1.0 + waveGlow * 0.85 + uChaos * 0.45;
            gl_PointSize = aSize * sizeBoost * uPixelRatio * (290.0 / max(1.0, -mvPosition.z));
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;

          void main() {
            vec2 uv = gl_PointCoord - vec2(0.5);
            float d = length(uv);
            if (d > 0.5) discard;
            float strength = pow(1.0 - d * 2.0, 1.8);
            gl_FragColor = vec4(vColor * (1.1 + strength * 0.4), strength * vAlpha);
          }
        `,
      }),
    []
  );

  useEffect(() => {
    if (branchRef.current) {
      for (let i = 0; i < blueprint.branches.length; i++) {
        branchRef.current.setColorAt(i, blueprint.branches[i].color);
      }
      if (branchRef.current.instanceColor) branchRef.current.instanceColor.needsUpdate = true;
    }
    if (fairyRef.current) {
      for (let i = 0; i < blueprint.fairyLights.length; i++) {
        _col.set('#FFE79E');
        fairyRef.current.setColorAt(i, _col);
      }
      if (fairyRef.current.instanceColor) fairyRef.current.instanceColor.needsUpdate = true;
    }
  }, [blueprint]);

  useEffect(() => {
    return () => {
      pineSprayTexture.dispose();
      wingTexture.dispose();
      frondGeo.dispose();
      sphereGeo.dispose();
      bulbGeo.dispose();
      starGeo.dispose();
      wingGeo.dispose();
      branchMat.dispose();
      fairyMat.dispose();
      goldMat.dispose();
      burgundyMat.dispose();
      champagneMat.dispose();
      wingMat.dispose();
      starMat.dispose();
      particleGeometry.dispose();
      particleMaterial.dispose();
    };
  }, [
    pineSprayTexture,
    wingTexture,
    frondGeo,
    sphereGeo,
    bulbGeo,
    starGeo,
    wingGeo,
    branchMat,
    fairyMat,
    goldMat,
    burgundyMat,
    champagneMat,
    wingMat,
    starMat,
    particleGeometry,
    particleMaterial,
  ]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const growth = growthProgressRef.current;
    const chaos = chaosFactorRef.current;

    particleMaterial.uniforms.uTime.value = t;
    particleMaterial.uniforms.uGrowth.value = growth;
    particleMaterial.uniforms.uChaos.value = chaos;

    // 1. Trunk, Wide Gold-Rimmed Pedestal & Cream Skirt Gifts
    if (trunkGroupRef.current) {
      const trunkAppear = THREE.MathUtils.smoothstep(growth, 0.02, 0.35) * (1 - chaos * 0.92);
      trunkGroupRef.current.scale.set(
        Math.max(0.001, trunkAppear),
        Math.max(0.001, trunkAppear),
        Math.max(0.001, trunkAppear)
      );
      trunkGroupRef.current.visible = trunkAppear > 0.01;
    }

    // 2. Volumetric Pine-Needle Boughs
    if (branchRef.current) {
      const list = blueprint.branches;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        const appear = THREE.MathUtils.smoothstep(growth, b.heightNorm * 0.65, b.heightNorm * 0.65 + 0.25);
        _vec.lerpVectors(b.targetPos, b.chaosPos, chaos);
        if (chaos > 0.02) {
          _vec.y += Math.sin(t * 0.6 + i) * 0.25 * chaos;
        }
        _quat.slerpQuaternions(b.targetQuat, b.chaosQuat, chaos);
        const chaosShrink = 1 - chaos * 0.72;
        _scale.copy(b.targetScale).multiplyScalar(appear * chaosShrink);
        _obj.position.copy(_vec);
        _obj.quaternion.copy(_quat);
        _obj.scale.copy(_scale);
        _obj.updateMatrix();
        branchRef.current.setMatrixAt(i, _obj.matrix);
      }
      branchRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Crisp Starry Warm-Gold Fairy Pinpoints
    if (fairyRef.current) {
      const list = blueprint.fairyLights;
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const appear = THREE.MathUtils.smoothstep(growth, 0.1 + f.heightNorm * 0.68, 0.28 + f.heightNorm * 0.68);
        _vec.lerpVectors(f.targetPos, f.chaosPos, chaos);
        if (chaos > 0.01) {
          _vec.x += Math.sin(t * 0.8 + f.phase) * 0.35 * chaos;
          _vec.y += Math.cos(t * 0.7 + f.phase) * 0.35 * chaos;
        }
        const flicker =
          0.72 +
          0.28 * Math.sin(t * f.speed + f.phase) +
          0.16 * Math.sin(t * (f.speed * 1.9 + 0.7) + f.phase * 2.1);
        const s = f.scale * appear * flicker * (1 + chaos * 0.55);
        _obj.position.copy(_vec);
        _obj.rotation.set(0, 0, 0);
        _obj.scale.setScalar(s);
        _obj.updateMatrix();
        fairyRef.current.setMatrixAt(i, _obj.matrix);
      }
      fairyRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Gold Baubles
    if (goldRef.current) {
      const list = blueprint.goldBaubles;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        const appear = THREE.MathUtils.smoothstep(growth, 0.22 + g.heightNorm * 0.62, 0.38 + g.heightNorm * 0.62);
        _vec.lerpVectors(g.targetPos, g.chaosPos, chaos);
        if (chaos > 0.01) _vec.y += Math.sin(t * g.speed + g.phase) * 0.3 * chaos;
        _obj.position.copy(_vec);
        _obj.rotation.set(0, t * 0.3 + g.phase, 0);
        _obj.scale.setScalar(g.scale * appear * (1 - chaos * 0.45));
        _obj.updateMatrix();
        goldRef.current.setMatrixAt(i, _obj.matrix);
      }
      goldRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Burgundy Accents
    if (burgundyRef.current) {
      const list = blueprint.burgundyBaubles;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        const appear = THREE.MathUtils.smoothstep(growth, 0.25 + b.heightNorm * 0.6, 0.41 + b.heightNorm * 0.6);
        _vec.lerpVectors(b.targetPos, b.chaosPos, chaos);
        if (chaos > 0.01) _vec.y += Math.cos(t * b.speed + b.phase) * 0.3 * chaos;
        _obj.position.copy(_vec);
        _obj.rotation.set(0, t * 0.25 + b.phase, 0);
        _obj.scale.setScalar(b.scale * appear * (1 - chaos * 0.45));
        _obj.updateMatrix();
        burgundyRef.current.setMatrixAt(i, _obj.matrix);
      }
      burgundyRef.current.instanceMatrix.needsUpdate = true;
    }

    // 6. Pearl Champagne Ornaments
    if (champagneRef.current) {
      const list = blueprint.champagneFinials;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const appear = THREE.MathUtils.smoothstep(growth, 0.28 + c.heightNorm * 0.58, 0.44 + c.heightNorm * 0.58);
        _vec.lerpVectors(c.targetPos, c.chaosPos, chaos);
        _obj.position.copy(_vec);
        _obj.rotation.set(0, t * 0.4 + c.phase, 0);
        _obj.scale.setScalar(c.scale * appear * (1 - chaos * 0.42));
        _obj.updateMatrix();
        champagneRef.current.setMatrixAt(i, _obj.matrix);
      }
      champagneRef.current.instanceMatrix.needsUpdate = true;
    }

    // 7. Delicate Translucent Luminous Butterflies
    for (let i = 0; i < blueprint.butterflies.length; i++) {
      const grp = butterflyRefs.current[i];
      if (!grp) continue;
      const bf = blueprint.butterflies[i];
      const appear = THREE.MathUtils.smoothstep(growth, 0.42 + bf.heightNorm * 0.46, 0.56 + bf.heightNorm * 0.44);
      grp.visible = appear > 0.02;
      if (!grp.visible) continue;

      _vec.lerpVectors(bf.targetPos, bf.chaosPos, chaos);
      _vec.y += Math.sin(t * 1.3 + bf.phase) * (0.035 + chaos * 0.32);
      grp.position.copy(_vec);
      grp.rotation.copy(bf.targetEuler);
      grp.rotation.y += Math.sin(t * 0.4 + bf.phase) * (0.05 + chaos * 0.55);
      grp.scale.setScalar(bf.scale * appear * (1 - chaos * 0.35));

      const flap = 0.25 + Math.sin(t * 4.2 + bf.phase) * 0.32;
      const leftWing = grp.children[0];
      const rightWing = grp.children[1];
      if (leftWing) leftWing.rotation.y = -flap;
      if (rightWing) rightWing.rotation.y = Math.PI + flap;
    }

    // 8. Metallic Gold Topper Star
    if (starGroupRef.current) {
      const starAppear = THREE.MathUtils.smoothstep(growth, 0.84, 1.0);
      starGroupRef.current.visible = starAppear > 0.01;
      _vec.set(0, 9.82, 0);
      if (chaos > 0.01) {
        _vec.y += chaos * 2.2 + Math.sin(t * 0.9) * 0.4 * chaos;
        _vec.x += Math.sin(t * 0.6) * 1.4 * chaos;
      }
      starGroupRef.current.position.copy(_vec);
      starGroupRef.current.rotation.y = t * 0.55;
      const pulse = 1 + Math.sin(t * 2.6) * 0.05;
      starGroupRef.current.scale.setScalar(starAppear * pulse);
      starMat.emissiveIntensity = 1.1 + starAppear * 1.85;
    }
  });

  return (
    <group name="luxury-christmas-tree">
      {/* GPU Foliage & Golden Growth Particle Cloud */}
      <points geometry={particleGeometry} material={particleMaterial} frustumCulled={false} />

      {/* Trunk, Wide Gold-Rimmed Pedestal & Cream Skirt Gifts */}
      <group ref={trunkGroupRef}>
        <mesh position={[0, 4.1, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.14, 0.48, 7.8, 14]} />
          <meshStandardMaterial color="#2C1B12" roughness={0.9} metalness={0.05} />
        </mesh>

        {/* Sleek Circular Dark-Velvet Pedestal with Glowing Golden Rim */}
        <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[3.42, 3.54, 0.32, 56]} />
          <meshStandardMaterial color="#121A16" roughness={0.55} metalness={0.28} />
        </mesh>
        <mesh position={[0, 0.31, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[3.44, 0.055, 14, 72]} />
          <primitive object={goldMat} attach="material" />
        </mesh>

        {/* Cream-Ivory & Gold-Ribbon Gift Boxes Nestled Along the Pedestal Skirt */}
        {BASE_SKIRT_GIFTS.map((gift, idx) => {
          const [w, h, d] = gift.size;
          return (
            <group key={idx} position={gift.pos} rotation={[0, gift.rotY, 0]}>
              <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[w, h, d]} />
                <meshStandardMaterial color={gift.boxColor} roughness={0.48} metalness={0.08} />
              </mesh>
              <mesh position={[0, h - 0.03, 0]} castShadow>
                <boxGeometry args={[w + 0.04, 0.09, d + 0.04]} />
                <meshStandardMaterial color={gift.boxColor} roughness={0.44} metalness={0.10} />
              </mesh>
              <mesh position={[0, h / 2 + 0.005, 0]}>
                <boxGeometry args={[w + 0.055, h + 0.03, 0.075]} />
                <meshStandardMaterial color={gift.ribbonColor} metalness={0.88} roughness={0.2} />
              </mesh>
              <mesh position={[0, h / 2 + 0.005, 0]}>
                <boxGeometry args={[0.075, h + 0.03, d + 0.055]} />
                <meshStandardMaterial color={gift.ribbonColor} metalness={0.88} roughness={0.2} />
              </mesh>
            </group>
          );
        })}

        {/* Warm internal core lights illuminating inner pine boughs */}
        <pointLight position={[0, 2.5, 0.5]} color="#FFCC66" intensity={1.85} distance={6.2} decay={2} />
        <pointLight position={[0, 5.2, 0.35]} color="#FFD478" intensity={1.55} distance={5.4} decay={2} />
        <pointLight position={[0, 7.6, 0.2]} color="#FFE094" intensity={1.25} distance={4.5} decay={2} />
      </group>

      {/* Volumetric Pine-Needle Bough Sprays */}
      <instancedMesh
        ref={branchRef}
        args={[frondGeo, branchMat, blueprint.branches.length]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />

      {/* Warm Yellow Starry Fairy Lights */}
      <instancedMesh
        ref={fairyRef}
        args={[bulbGeo, fairyMat, blueprint.fairyLights.length]}
        frustumCulled={false}
      />

      {/* Metallic Gold Baubles */}
      <instancedMesh
        ref={goldRef}
        args={[sphereGeo, goldMat, blueprint.goldBaubles.length]}
        castShadow
        frustumCulled={false}
      />

      {/* Burgundy Lacquer Baubles */}
      <instancedMesh
        ref={burgundyRef}
        args={[sphereGeo, burgundyMat, blueprint.burgundyBaubles.length]}
        castShadow
        frustumCulled={false}
      />

      {/* Pearl Champagne Baubles */}
      <instancedMesh
        ref={champagneRef}
        args={[sphereGeo, champagneMat, blueprint.champagneFinials.length]}
        castShadow
        frustumCulled={false}
      />

      {/* Delicate Translucent Veined Butterflies */}
      {blueprint.butterflies.map((_, idx) => (
        <group
          key={idx}
          ref={(el) => {
            butterflyRefs.current[idx] = el;
          }}
        >
          <mesh geometry={wingGeo} material={wingMat} />
          <mesh geometry={wingGeo} material={wingMat} rotation={[0, Math.PI, 0]} />
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <capsuleGeometry args={[0.025, 0.24, 4, 8]} />
            <primitive object={goldMat} attach="material" />
          </mesh>
        </group>
      ))}

      {/* Metallic Gold Star Topper */}
      <group ref={starGroupRef} position={[0, 9.82, 0]}>
        <mesh geometry={starGeo} material={starMat} />
        <pointLight color="#FFD466" intensity={2.8} distance={7} decay={2} />
      </group>
    </group>
  );
}
