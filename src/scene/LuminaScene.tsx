import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  ActiveHandStreamPayload,
  RibbonInteractionState,
  TreeLifecycleState,
  TreePolaroidOrnament,
} from '../types/lumina';
import { Atmosphere } from './Atmosphere';
import { ChristmasGiftsEffect } from './ChristmasGiftsEffect';
import { ChristmasTree } from './ChristmasTree';
import { FireworksEffect } from './FireworksEffect';
import { GoldenRibbonEffect } from './GoldenRibbonEffect';
import { PolaroidMemories, type ZoomedPolaroidTarget } from './PolaroidMemories';
import { SnowfallEffect } from './SnowfallEffect';
import { SnowmanEffect } from './SnowmanEffect';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function StudioEnvironmentRig() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new RoomEnvironment();
    const renderTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = renderTarget.texture;
    scene.environmentIntensity = 0.65;

    return () => {
      scene.environment = null;
      renderTarget.dispose();
      envScene.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  return null;
}

interface SceneControllerProps {
  lifecycleState: TreeLifecycleState;
  onTreeGrowthComplete: () => void;
  snowmanVisible: boolean;
  snowmanSpawnedAt: number;
  snowfallUntil: number;
  snowfallIntensity: number;
  fireworkToken: number;
  ribbonArmToken: number;
  activeHandRef: React.MutableRefObject<ActiveHandStreamPayload>;
  onRibbonStateChange: (state: RibbonInteractionState) => void;
  ribbonResetToken: number;
  giftsVisible: boolean;
  giftsSpawnedAt: number;
  treePolaroids: TreePolaroidOrnament[];
  zoomedPolaroid: ZoomedPolaroidTarget | null;
  isSoftwareGl: boolean;
}

function SceneContent({
  lifecycleState,
  onTreeGrowthComplete,
  snowmanVisible,
  snowmanSpawnedAt,
  snowfallUntil,
  snowfallIntensity,
  fireworkToken,
  ribbonArmToken,
  activeHandRef,
  onRibbonStateChange,
  ribbonResetToken,
  giftsVisible,
  giftsSpawnedAt,
  treePolaroids,
  zoomedPolaroid,
  isSoftwareGl,
}: SceneControllerProps) {
  const growthProgressRef = useRef<number>(lifecycleState === 'INITIAL' ? 0 : 1);
  const chaosFactorRef = useRef<number>(lifecycleState === 'CHAOS' ? 1 : 0);
  const growthNotifiedRef = useRef<boolean>(false);

  useEffect(() => {
    if (lifecycleState === 'INITIAL') {
      growthProgressRef.current = 0;
      chaosFactorRef.current = 0;
      growthNotifiedRef.current = false;
    } else if (lifecycleState === 'TREE_GROWTH') {
      growthNotifiedRef.current = false;
    }
  }, [lifecycleState]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);

    if (lifecycleState === 'TREE_GROWTH') {
      growthProgressRef.current = Math.min(1, growthProgressRef.current + dt / 4.4);
      if (growthProgressRef.current >= 1 && !growthNotifiedRef.current) {
        growthNotifiedRef.current = true;
        onTreeGrowthComplete();
      }
    } else if (lifecycleState === 'FORMED' || lifecycleState === 'CHAOS') {
      growthProgressRef.current = 1;
    }

    const targetChaos = lifecycleState === 'CHAOS' ? 1 : 0;
    chaosFactorRef.current = THREE.MathUtils.damp(chaosFactorRef.current, targetChaos, 2.6, dt);
  });

  return (
    <>
      <color attach="background" args={['#040706']} />
      <fogExp2 attach="fog" args={['#040706', 0.018]} />

      <StudioEnvironmentRig />

      {/* Warm/Cool luxury 3-point lighting */}
      <hemisphereLight args={['#1F3448', '#1A140B', 0.45]} />
      <directionalLight
        position={[7, 14, 10]}
        intensity={1.75}
        color="#FFE9C2"
        castShadow={!isSoftwareGl}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={13}
        shadow-camera-bottom={-3}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-9, 8, -7]} intensity={0.65} color="#7896B8" />
      <pointLight position={[0, 4.8, 2.2]} intensity={2.1} distance={14} decay={2} color="#FFD275" />

      <Atmosphere />

      <ChristmasTree
        growthProgressRef={growthProgressRef}
        chaosFactorRef={chaosFactorRef}
      />

      <SnowmanEffect visible={snowmanVisible} spawnedAt={snowmanSpawnedAt} />
      <SnowfallEffect activeUntil={snowfallUntil} intensity={snowfallIntensity} />
      <FireworksEffect triggerToken={fireworkToken} />
      <GoldenRibbonEffect
        armToken={ribbonArmToken}
        activeHandRef={activeHandRef}
        onRibbonStateChange={onRibbonStateChange}
        resetToken={ribbonResetToken}
        chaosFactorRef={chaosFactorRef}
      />
      <ChristmasGiftsEffect visible={giftsVisible} spawnedAt={giftsSpawnedAt} />
      <PolaroidMemories
        ornaments={treePolaroids}
        zoomTarget={zoomedPolaroid}
        activeHandRef={activeHandRef}
        growthProgressRef={growthProgressRef}
        chaosFactorRef={chaosFactorRef}
      />

      <OrbitControls
        target={[0, 4.5, 0]}
        enablePan={false}
        enableDamping={!isSoftwareGl}
        dampingFactor={0.05}
        minDistance={10}
        maxDistance={30}
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.51}
      />

      {!isSoftwareGl && (
        <EffectComposer multisampling={0}>
          <Bloom
            mipmapBlur
            luminanceThreshold={1.08}
            intensity={0.62}
            radius={0.48}
          />
          <Vignette eskil={false} offset={0.18} darkness={0.58} />
        </EffectComposer>
      )}
    </>
  );
}

export function LuminaScene(props: Omit<SceneControllerProps, 'isSoftwareGl'>) {
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
  const [webglError, setWebglError] = useState<string | null>(null);

  if (webglError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#040706] p-8 text-center">
        <p className="font-serif text-2xl text-[#E6CE9A]">3D Viewport Unavailable</p>
        <p className="mt-2 max-w-md text-sm text-[#A8A49B]">{webglError}</p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-[#040706]">
      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 2]}
        camera={{ position: [0, 4, 20], fov: 42, near: 0.1, far: 160 }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setWebglError('WebGL graphics context was lost. Please refresh the page.');
          });
        }}
      >
        <Suspense fallback={null}>
          <SceneContent {...props} isSoftwareGl={isSoftwareGl} />
        </Suspense>
      </Canvas>
    </div>
  );
}
