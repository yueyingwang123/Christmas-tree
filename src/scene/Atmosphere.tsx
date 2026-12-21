import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export function Atmosphere() {
  const dustRef = useRef<THREE.Points>(null);

  const starData = useMemo(() => {
    const count = 750;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c1 = new THREE.Color('#FAF6EE');
    const c2 = new THREE.Color('#E6CE9A');
    for (let i = 0; i < count; i++) {
      const r = 32 + Math.random() * 48;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.85 + 0.08); // Upper hemisphere
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi) + 1.0;
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 8;

      const c = Math.random() > 0.4 ? c1 : c2;
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }, []);

  const dustData = useMemo(() => {
    const count = 320;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = 0.4 + Math.random() * 12;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return geo;
  }, []);

  const radialShadowTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
      grad.addColorStop(0, 'rgba(212, 175, 55, 0.24)');
      grad.addColorStop(0.45, 'rgba(12, 46, 30, 0.16)');
      grad.addColorStop(1, 'rgba(5, 8, 7, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      starData.dispose();
      dustData.dispose();
      radialShadowTex.dispose();
    };
  }, [starData, dustData, radialShadowTex]);

  useFrame((_, delta) => {
    if (dustRef.current) {
      dustRef.current.rotation.y += delta * 0.025;
    }
  });

  return (
    <group name="luxury-atmosphere">
      {/* Ground plane with subtle metallic sheen */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[32, 64]} />
        <meshStandardMaterial
          color="#060B09"
          roughness={0.58}
          metalness={0.35}
          envMapIntensity={0.45}
        />
      </mesh>

      {/* Soft golden aura & grounding ring under the tree */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[12, 12]} />
        <meshBasicMaterial
          map={radialShadowTex}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Subtle gold inlay rings on the obsidian floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[4.15, 4.21, 96]} />
        <meshStandardMaterial
          color="#D4AF37"
          metalness={0.92}
          roughness={0.22}
          emissive="#8F6F1E"
          emissiveIntensity={0.35}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[6.8, 6.83, 96]} />
        <meshStandardMaterial
          color="#E6CE9A"
          metalness={0.88}
          roughness={0.28}
          transparent
          opacity={0.45}
        />
      </mesh>

      {/* Distant Starfield */}
      <points geometry={starData}>
        <pointsMaterial
          size={0.14}
          vertexColors
          transparent
          opacity={0.78}
          sizeAttenuation
          depthWrite={false}
        />
      </points>

      {/* Floating ambient golden dust */}
      <points ref={dustRef} geometry={dustData}>
        <pointsMaterial
          color="#F3D578"
          size={0.07}
          transparent
          opacity={0.42}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
