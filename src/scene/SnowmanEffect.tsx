import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface SnowmanEffectProps {
  visible: boolean;
  spawnedAt: number;
}

export function SnowmanEffect({ visible, spawnedAt }: SnowmanEffectProps) {
  const groupRef = useRef<THREE.Group>(null);
  const auraRef = useRef<THREE.Points>(null);

  const auraGeo = useMemo(() => {
    const count = 90;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.65 + Math.random() * 0.9;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.2 + Math.random() * 2.5;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => {
    return () => {
      auraGeo.dispose();
    };
  }, [auraGeo]);

  useFrame((state) => {
    if (!groupRef.current) return;
    if (!visible) {
      groupRef.current.visible = false;
      return;
    }
    groupRef.current.visible = true;
    const elapsed = Math.max(0, (performance.now() - spawnedAt) / 1000);
    // Magical assembly bounce + spring settle
    const t = Math.min(1, elapsed / 1.35);
    const easeOutBack =
      t < 1 ? 1 + 2.1 * Math.pow(t - 1, 3) + 1.1 * Math.pow(t - 1, 2) : 1;

    groupRef.current.scale.setScalar(Math.max(0.001, easeOutBack));
    groupRef.current.rotation.y =
      0.38 + (1 - Math.min(1, elapsed / 1.2)) * Math.PI * 1.5 + Math.sin(state.clock.elapsedTime * 1.1) * 0.04;

    if (auraRef.current) {
      auraRef.current.rotation.y = state.clock.elapsedTime * 0.55;
      auraRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.5) * 0.08;
    }
  });

  return (
    <group ref={groupRef} position={[-4.5, 0, 1.6]} visible={false} name="luxury-snowman">
      {/* Bottom snow sphere */}
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <sphereGeometry args={[0.74, 28, 28]} />
        <meshStandardMaterial color="#F4F2ED" roughness={0.78} metalness={0.04} />
      </mesh>

      {/* Middle torso snow sphere */}
      <mesh position={[0, 1.72, 0]} castShadow receiveShadow>
        <sphereGeometry args={[0.54, 28, 28]} />
        <meshStandardMaterial color="#F7F5F0" roughness={0.75} metalness={0.04} />
      </mesh>

      {/* Head snow sphere */}
      <mesh position={[0, 2.48, 0]} castShadow receiveShadow>
        <sphereGeometry args={[0.38, 28, 28]} />
        <meshStandardMaterial color="#FAF8F3" roughness={0.72} metalness={0.04} />
      </mesh>

      {/* Coal eyes */}
      <mesh position={[-0.12, 2.55, 0.34]}>
        <sphereGeometry args={[0.042, 12, 12]} />
        <meshStandardMaterial color="#141414" roughness={0.35} />
      </mesh>
      <mesh position={[0.12, 2.55, 0.34]}>
        <sphereGeometry args={[0.042, 12, 12]} />
        <meshStandardMaterial color="#141414" roughness={0.35} />
      </mesh>

      {/* Orange carrot nose */}
      <mesh position={[0, 2.46, 0.44]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <coneGeometry args={[0.055, 0.28, 12]} />
        <meshStandardMaterial color="#D96B27" roughness={0.55} />
      </mesh>

      {/* Coal smile dots */}
      {[-0.1, -0.045, 0.045, 0.1].map((sx, idx) => (
        <mesh key={idx} position={[sx, 2.34 - (idx === 1 || idx === 2 ? 0.025 : 0), 0.345]}>
          <sphereGeometry args={[0.022, 8, 8]} />
          <meshStandardMaterial color="#181818" roughness={0.4} />
        </mesh>
      ))}

      {/* Dark buttons down the torso */}
      {[1.92, 1.7, 1.48].map((by, idx) => (
        <mesh key={idx} position={[0, by, 0.51 - idx * 0.02]}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshStandardMaterial color="#1B1817" roughness={0.3} metalness={0.2} />
        </mesh>
      ))}

      {/* Burgundy velvet scarf */}
      <mesh position={[0, 2.13, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.37, 0.085, 14, 32]} />
        <meshStandardMaterial color="#7C1322" roughness={0.68} />
      </mesh>
      <mesh position={[0.24, 1.86, 0.34]} rotation={[0.18, 0.15, -0.22]} castShadow>
        <boxGeometry args={[0.15, 0.55, 0.06]} />
        <meshStandardMaterial color="#7C1322" roughness={0.68} />
      </mesh>
      <mesh position={[0.24, 1.56, 0.39]} rotation={[0.18, 0.15, -0.22]}>
        <boxGeometry args={[0.15, 0.06, 0.065]} />
        <meshStandardMaterial color="#D4AF37" roughness={0.3} metalness={0.85} />
      </mesh>

      {/* Festive top hat with metallic gold ribbon band */}
      <group position={[0, 2.82, -0.02]} rotation={[-0.08, 0, 0.08]}>
        <mesh position={[0, 0, 0]} castShadow>
          <cylinderGeometry args={[0.46, 0.46, 0.05, 28]} />
          <meshStandardMaterial color="#161918" roughness={0.45} metalness={0.15} />
        </mesh>
        <mesh position={[0, 0.24, 0]} castShadow>
          <cylinderGeometry args={[0.29, 0.31, 0.45, 28]} />
          <meshStandardMaterial color="#161918" roughness={0.45} metalness={0.15} />
        </mesh>
        <mesh position={[0, 0.075, 0]}>
          <cylinderGeometry args={[0.318, 0.318, 0.075, 28]} />
          <meshStandardMaterial color="#D4AF37" roughness={0.2} metalness={0.92} />
        </mesh>
      </group>

      {/* Sculpted twig arms */}
      <mesh position={[-0.65, 1.88, 0.05]} rotation={[0, 0, 0.72]} castShadow>
        <cylinderGeometry args={[0.024, 0.036, 0.78, 8]} />
        <meshStandardMaterial color="#3E2A1E" roughness={0.92} />
      </mesh>
      <mesh position={[0.65, 1.88, 0.05]} rotation={[0, 0, -0.72]} castShadow>
        <cylinderGeometry args={[0.024, 0.036, 0.78, 8]} />
        <meshStandardMaterial color="#3E2A1E" roughness={0.92} />
      </mesh>

      {/* Orbiting soft snow sparkles */}
      <points ref={auraRef} geometry={auraGeo}>
        <pointsMaterial
          color="#FAF6EE"
          size={0.085}
          transparent
          opacity={0.72}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
