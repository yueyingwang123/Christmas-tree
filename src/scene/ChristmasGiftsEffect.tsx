import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface ChristmasGiftsEffectProps {
  visible: boolean;
  spawnedAt: number;
}

interface GiftSpec {
  pos: [number, number, number];
  rotY: number;
  size: [number, number, number];
  boxColor: string;
  ribbonColor: string;
  delay: number;
}

const GIFT_SPECS: GiftSpec[] = [
  { pos: [-2.15, 0, 2.35], rotY: 0.42, size: [0.95, 0.72, 0.95], boxColor: '#7A1020', ribbonColor: '#D4AF37', delay: 0.0 },
  { pos: [2.25, 0, 2.15], rotY: -0.35, size: [1.08, 0.68, 0.88], boxColor: '#630C19', ribbonColor: '#E6CE9A', delay: 0.12 },
  { pos: [0.85, 0, 3.05], rotY: 0.18, size: [0.76, 0.82, 0.76], boxColor: '#C59B38', ribbonColor: '#7A1020', delay: 0.22 },
  { pos: [-0.95, 0, 3.15], rotY: -0.25, size: [0.84, 0.56, 0.84], boxColor: '#8C1626', ribbonColor: '#F3D578', delay: 0.32 },
  { pos: [3.05, 0, 0.75], rotY: 0.65, size: [0.88, 0.78, 0.88], boxColor: '#7A1020', ribbonColor: '#D4AF37', delay: 0.40 },
  { pos: [-3.05, 0, 0.55], rotY: -0.58, size: [0.78, 0.64, 0.92], boxColor: '#DFC487', ribbonColor: '#8C1626', delay: 0.48 },
  { pos: [1.85, 0, -2.05], rotY: 0.3, size: [1.02, 0.86, 1.02], boxColor: '#6E0F1D', ribbonColor: '#D4AF37', delay: 0.56 },
];

function LuxuryGiftBox({
  spec,
  spawnedAt,
}: {
  spec: GiftSpec;
  spawnedAt: number;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const [w, h, d] = spec.size;

  useFrame(() => {
    if (!grpRef.current) return;
    const elapsed = Math.max(0, (performance.now() - spawnedAt) / 1000);
    const localT = Math.max(0, elapsed - spec.delay);
    const p = Math.min(1, localT / 1.1);
    if (p <= 0) {
      grpRef.current.visible = false;
      return;
    }
    grpRef.current.visible = true;
    const easeOut = 1 - Math.pow(1 - p, 3);
    const lift = (1 - easeOut) * 1.45;
    grpRef.current.position.set(spec.pos[0], lift, spec.pos[2]);
    grpRef.current.scale.setScalar(Math.max(0.001, easeOut));
    grpRef.current.rotation.y = spec.rotY + (1 - easeOut) * 0.9;
  });

  return (
    <group ref={grpRef} position={spec.pos} rotation={[0, spec.rotY, 0]} visible={false}>
      {/* Main gift box body */}
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshPhysicalMaterial
          color={spec.boxColor}
          roughness={0.35}
          metalness={spec.boxColor === '#C59B38' || spec.boxColor === '#DFC487' ? 0.72 : 0.18}
          clearcoat={0.45}
        />
      </mesh>

      {/* Slightly overhanging lid */}
      <mesh position={[0, h - 0.05, 0]} castShadow>
        <boxGeometry args={[w + 0.06, 0.14, d + 0.06]} />
        <meshPhysicalMaterial
          color={spec.boxColor}
          roughness={0.32}
          metalness={spec.boxColor === '#C59B38' || spec.boxColor === '#DFC487' ? 0.75 : 0.22}
          clearcoat={0.5}
        />
      </mesh>

      {/* Crossed metallic ribbons */}
      <mesh position={[0, h / 2 + 0.01, 0]}>
        <boxGeometry args={[w + 0.08, h + 0.04, 0.11]} />
        <meshStandardMaterial color={spec.ribbonColor} metalness={0.9} roughness={0.18} />
      </mesh>
      <mesh position={[0, h / 2 + 0.01, 0]}>
        <boxGeometry args={[0.11, h + 0.04, d + 0.08]} />
        <meshStandardMaterial color={spec.ribbonColor} metalness={0.9} roughness={0.18} />
      </mesh>

      {/* Sculpted 4-loop ribbon bow on top */}
      <group position={[0, h + 0.08, 0]}>
        {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((ang, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(ang) * 0.11, 0.04, Math.sin(ang) * 0.11]}
            rotation={[0.45 * Math.sin(ang), -ang, 0.45 * Math.cos(ang)]}
          >
            <torusGeometry args={[0.11, 0.032, 10, 22]} />
            <meshStandardMaterial color={spec.ribbonColor} metalness={0.92} roughness={0.16} />
          </mesh>
        ))}
        <mesh position={[0, 0.04, 0]}>
          <sphereGeometry args={[0.065, 12, 12]} />
          <meshStandardMaterial color={spec.ribbonColor} metalness={0.92} roughness={0.15} />
        </mesh>
      </group>
    </group>
  );
}

export function ChristmasGiftsEffect({ visible, spawnedAt }: ChristmasGiftsEffectProps) {
  const sparkleRef = useRef<THREE.Points>(null);

  const sparkleGeo = useMemo(() => {
    const count = 220;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.4 + Math.random() * 2.4;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.15 + Math.random() * 1.6;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => {
    return () => {
      sparkleGeo.dispose();
    };
  }, [sparkleGeo]);

  useFrame((state) => {
    if (!visible) return;
    if (sparkleRef.current) {
      sparkleRef.current.rotation.y = state.clock.elapsedTime * 0.35;
      const mat = sparkleRef.current.material as THREE.PointsMaterial;
      mat.opacity = 0.45 + Math.sin(state.clock.elapsedTime * 2.2) * 0.2;
    }
  });

  if (!visible) return null;

  return (
    <group name="luxury-christmas-gifts">
      {GIFT_SPECS.map((spec, idx) => (
        <LuxuryGiftBox key={idx} spec={spec} spawnedAt={spawnedAt} />
      ))}
      <points ref={sparkleRef} geometry={sparkleGeo}>
        <pointsMaterial
          color="#F5D270"
          size={0.095}
          transparent
          opacity={0.55}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
