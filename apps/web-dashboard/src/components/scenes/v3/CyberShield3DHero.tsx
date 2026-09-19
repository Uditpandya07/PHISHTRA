import { useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Edges } from '@react-three/drei';
import * as THREE from 'three';

// Color Palette
const ELECTRIC_CYAN = '#00f0ff';
const ULTRA_VIOLET = '#8b5cf6';

// Shield Geometry Generator (Faceted 3D Beveled Polygon)
function createShieldShape(isLeft: boolean) {
  const shape = new THREE.Shape();
  const sign = isLeft ? -1 : 1;
  const w = 1.4;
  const topH = 1.8;
  const botH = 2.2;

  shape.moveTo(0, topH);
  shape.lineTo(sign * w, topH * 0.7);
  shape.lineTo(sign * (w * 0.85), -botH * 0.35);
  shape.lineTo(0, -botH);
  shape.closePath();
  return shape;
}

// Extruded 3D Shield Mesh
function ShieldFacet({ isLeft }: { isLeft: boolean }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const shape = useMemo(() => createShieldShape(isLeft), [isLeft]);

  const extrudeSettings = useMemo(
    () => ({
      depth: 0.35,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 0.08,
      bevelThickness: 0.08,
    }),
    []
  );

  return (
    <mesh ref={meshRef} position={[0, 0, 0]}>
      <extrudeGeometry args={[shape, extrudeSettings]} />
      <meshPhysicalMaterial
        color={isLeft ? ELECTRIC_CYAN : '#3b82f6'}
        emissive={isLeft ? ELECTRIC_CYAN : ULTRA_VIOLET}
        emissiveIntensity={isLeft ? 0.35 : 0.2}
        metalness={0.88}
        roughness={0.18}
        clearcoat={1.0}
        clearcoatRoughness={0.1}
        reflectivity={0.9}
      />
      <Edges
        scale={1.002}
        threshold={15}
        color={isLeft ? '#ffffff' : ELECTRIC_CYAN}
      />
    </mesh>
  );
}

// Outer Holographic 3D Hexagonal Cyber Ring
function HexagonCyberRing() {
  const ringRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (ringRef.current) {
      ringRef.current.rotation.z = state.clock.elapsedTime * 0.15;
      ringRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.4) * 0.12;
    }
  });

  return (
    <group ref={ringRef} position={[0, 0, -0.2]}>
      <lineLoop>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[
              new Float32Array(
                Array.from({ length: 7 }, (_, i) => {
                  const angle = (i * Math.PI) / 3 - Math.PI / 6;
                  return [3.2 * Math.cos(angle), 3.2 * Math.sin(angle), 0];
                }).flat()
              ),
              3,
            ]}
          />
        </bufferGeometry>
        <lineBasicMaterial color={ELECTRIC_CYAN} linewidth={2} transparent opacity={0.65} />
      </lineLoop>

      {/* Vertex Tech Nodes */}
      {Array.from({ length: 6 }).map((_, i) => {
        const angle = (i * Math.PI) / 3 - Math.PI / 6;
        const x = 3.2 * Math.cos(angle);
        const y = 3.2 * Math.sin(angle);
        return (
          <mesh key={i} position={[x, y, 0]}>
            <sphereGeometry args={[0.08, 16, 16]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        );
      })}
    </group>
  );
}

// Inner Gyroscope Orbital Ring (Counter-rotating)
function GyroOrbitalRing() {
  const gyroRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (gyroRef.current) {
      gyroRef.current.rotation.x = -state.clock.elapsedTime * 0.25;
      gyroRef.current.rotation.y = state.clock.elapsedTime * 0.35;
    }
  });

  return (
    <mesh ref={gyroRef} position={[0, 0, 0]}>
      <torusGeometry args={[2.5, 0.035, 16, 64]} />
      <meshStandardMaterial
        color={ULTRA_VIOLET}
        emissive={ULTRA_VIOLET}
        emissiveIntensity={0.8}
        roughness={0.2}
        metalness={0.9}
      />
    </mesh>
  );
}

// 3D Ambient Dust Particles
function ParticleField() {
  const count = 120;
  const positions = useMemo(() => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i += 3) {
      pos[i] = (Math.random() - 0.5) * 8.5;
      pos[i + 1] = (Math.random() - 0.5) * 8.5;
      pos[i + 2] = (Math.random() - 0.5) * 4.5;
    }
    return pos;
  }, [count]);

  const pointsRef = useRef<THREE.Points>(null);

  useFrame((state) => {
    if (pointsRef.current) {
      pointsRef.current.rotation.y = state.clock.elapsedTime * 0.04;
      pointsRef.current.rotation.x = state.clock.elapsedTime * 0.02;
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.065}
        color={ELECTRIC_CYAN}
        transparent
        opacity={0.65}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

// Central Glowing Core Emblem Disc
function CentralCorePulse() {
  const coreRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (coreRef.current) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 3) * 0.08;
      coreRef.current.scale.set(s, s, s);
    }
  });

  return (
    <mesh ref={coreRef} position={[0, -0.2, 0.42]}>
      <sphereGeometry args={[0.22, 32, 32]} />
      <meshStandardMaterial
        color="#ffffff"
        emissive={ELECTRIC_CYAN}
        emissiveIntensity={1.8}
        roughness={0.1}
      />
    </mesh>
  );
}

// Interactive Shield Group with Cursor-Reactive Smooth Physics
function ShieldRig({ mousePos }: { mousePos: { x: number; y: number } }) {
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame((state) => {
    if (groupRef.current) {
      // Smooth 3D tilt tracking cursor
      const targetRotY = mousePos.x * 0.45;
      const targetRotX = -mousePos.y * 0.45;
      groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, targetRotY, 0.06);
      groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, targetRotX, 0.06);

      // Subtle breathing float
      groupRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.5) * 0.12;
    }

    if (lightRef.current) {
      // Dynamic specular light orbits cursor
      lightRef.current.position.x = THREE.MathUtils.lerp(lightRef.current.position.x, mousePos.x * 5, 0.08);
      lightRef.current.position.y = THREE.MathUtils.lerp(lightRef.current.position.y, -mousePos.y * 5, 0.08);
    }
  });

  return (
    <group ref={groupRef}>
      {/* Specular Mouse-Tracking Light */}
      <pointLight ref={lightRef} position={[0, 0, 4.5]} intensity={2.2} color="#22d3ee" distance={12} />

      {/* Left and Right Shield Facets */}
      <group position={[0, 0, 0]}>
        <ShieldFacet isLeft={true} />
        <ShieldFacet isLeft={false} />
      </group>

      {/* Central Core Pulse */}
      <CentralCorePulse />

      {/* Orbital Cyber Ring */}
      <HexagonCyberRing />

      {/* Counter-rotating Gyro Ring */}
      <GyroOrbitalRing />
    </group>
  );
}

// Main Export Component
export default function CyberShield3DHero({ mousePos = { x: 0, y: 0 } }: { mousePos?: { x: number; y: number } }) {
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
      <Canvas
        camera={{ position: [0, 0, 7.2], fov: 48 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        style={{ pointerEvents: 'none' }}
      >
        {/* Cinematic Ambient & Key Lighting */}
        <ambientLight intensity={0.65} />
        <directionalLight position={[6, 8, 5]} intensity={1.8} color="#ffffff" />
        <directionalLight position={[-6, -4, 4]} intensity={1.2} color={ELECTRIC_CYAN} />
        <pointLight position={[0, 4, 3]} intensity={1.5} color={ULTRA_VIOLET} distance={10} />

        {/* Floating Particle Stars */}
        <Float speed={1.5} rotationIntensity={0.4} floatIntensity={0.6}>
          <ParticleField />
        </Float>

        {/* 3D Shield Interactive Rig */}
        <ShieldRig mousePos={mousePos} />
      </Canvas>
    </div>
  );
}
