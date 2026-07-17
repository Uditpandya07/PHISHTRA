import { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Sphere, MeshDistortMaterial } from '@react-three/drei';
import * as THREE from 'three';

interface CyberCoreProps {
  viewState?: 'overview' | 'licenses' | 'diagnostics';
}

function CoreSphere({ viewState }: CyberCoreProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<any>(null);

  useFrame((state) => {
    if (meshRef.current) {
      // Base rotation
      meshRef.current.rotation.x = state.clock.elapsedTime * (viewState === 'diagnostics' ? 0.8 : 0.2);
      meshRef.current.rotation.y = state.clock.elapsedTime * (viewState === 'diagnostics' ? 1.2 : 0.3);
    }
    
    if (materialRef.current) {
      const targetColor = viewState === 'diagnostics' ? new THREE.Color('#ff3333') : 
                          viewState === 'licenses' ? new THREE.Color('#33ffcc') : 
                          new THREE.Color('#00d2ff');
      materialRef.current.color.lerp(targetColor, 0.05);
      
      const targetDistort = viewState === 'diagnostics' ? 0.8 : 0.4;
      materialRef.current.distort = THREE.MathUtils.lerp(materialRef.current.distort, targetDistort, 0.05);
    }
  });

  return (
    <Sphere args={[1.5, 64, 64]} ref={meshRef}>
      <MeshDistortMaterial
        ref={materialRef}
        color="#00d2ff"
        attach="material"
        distort={0.4}
        speed={2}
        roughness={0.2}
        wireframe={true}
        transparent={true}
        opacity={viewState === 'diagnostics' ? 0.4 : 0.15}
      />
    </Sphere>
  );
}

function Particles({ viewState }: CyberCoreProps) {
  const count = viewState === 'diagnostics' ? 400 : 200;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) {
    positions[i] = (Math.random() - 0.5) * 10;
  }
  
  const particlesRef = useRef<THREE.Points>(null);

  useFrame((state) => {
    if (particlesRef.current) {
      particlesRef.current.rotation.y = state.clock.elapsedTime * (viewState === 'diagnostics' ? 0.2 : 0.05);
    }
  });

  return (
    <points ref={particlesRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
        />
      </bufferGeometry>
      <pointsMaterial size={0.05} color={viewState === 'diagnostics' ? '#ffaa00' : '#00ffff'} transparent opacity={0.4} sizeAttenuation />
    </points>
  );
}

function CameraRig({ viewState }: CyberCoreProps) {
  const { camera } = useThree();
  
  useFrame(() => {
    const targetPos = new THREE.Vector3(0, 0, 5);
    const targetLookAt = new THREE.Vector3(0, 0, 0);

    if (viewState === 'licenses') {
      targetPos.set(-2.5, 0, 4);
    } else if (viewState === 'diagnostics') {
      targetPos.set(0, 0, 2.5); // Zoomed in
    }

    camera.position.lerp(targetPos, 0.05);
    camera.lookAt(targetLookAt);
  });

  return null;
}

export default function CyberCore({ viewState = 'overview' }: CyberCoreProps) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none', opacity: 0.8 }}>
      <Canvas dpr={[1, 2]}>
        <CameraRig viewState={viewState} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1} color="#ffffff" />
        <CoreSphere viewState={viewState} />
        <Particles viewState={viewState} />
      </Canvas>
    </div>
  );
}
