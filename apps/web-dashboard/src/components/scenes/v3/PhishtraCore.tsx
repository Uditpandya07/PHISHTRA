import { useRef, useMemo, useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Float, Line, Edges } from '@react-three/drei';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';

// --- Geometry Generators ---

function createHexagonShape(radius: number, holeRadius?: number) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 2 + (Math.PI / 3) * i;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  if (holeRadius) {
    const hole = new THREE.Path();
    for (let i = 0; i < 6; i++) {
      const angle = Math.PI / 2 + (Math.PI / 3) * i;
      const x = Math.cos(angle) * holeRadius;
      const y = Math.sin(angle) * holeRadius;
      if (i === 0) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    }
    hole.closePath();
    shape.holes.push(hole);
  }

  return shape;
}

function createShieldShape(width: number, height: number) {
  const shape = new THREE.Shape();
  const topCorner = height * 0.5;
  const topCenter = height * 0.35;
  const mid = -height * 0.05;
  const bottom = -height * 0.5;
  const w = width * 0.5;

  // True Phishtra shield path
  shape.moveTo(0, topCenter);
  shape.lineTo(-w, topCorner); // Wide V top
  shape.lineTo(-w, mid); // Straight vertical side
  shape.lineTo(0, bottom); // Sharp point bottom
  shape.lineTo(w, mid);
  shape.lineTo(w, topCorner);
  shape.lineTo(0, topCenter);
  
  shape.closePath();
  return shape;
}

// --- Components ---

interface CoreProps {
  mouse: React.MutableRefObject<{ x: number; y: number }>;
  darkMode: boolean;
  scrollRef: React.MutableRefObject<number>;
}

function LogoOuterHexagon({ mouse, darkMode, scrollRef }: CoreProps) {
  const groupRef = useRef<THREE.Group>(null);
  
  const outerGeom = useMemo(() => new THREE.ExtrudeGeometry(createHexagonShape(3.0, 2.7), { depth: 0.4, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), []);
  const innerGeom = useMemo(() => new THREE.ExtrudeGeometry(createHexagonShape(2.5, 2.4), { depth: 0.2, bevelEnabled: false }), []);

  useFrame((state) => {
    if (!groupRef.current) return;
    const scrollY = scrollRef.current;
    
    // Parallax tracking + Scroll rotation
    const targetX = mouse.current.x * 0.2 + scrollY * 0.0002;
    const targetY = mouse.current.y * 0.2 - scrollY * 0.0005;
    
    groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, targetY, 0.05);
    groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, targetX, 0.05);
    // Z-axis parallax (layer separation on scroll)
    groupRef.current.position.z = THREE.MathUtils.lerp(groupRef.current.position.z, -0.2 - scrollY * 0.001, 0.05);
  });

  const baseColor = darkMode ? '#051a24' : '#e2e8f0';
  const backPlateColor = darkMode ? '#020813' : '#ffffff';

  return (
    <group ref={groupRef} position={[0, 0, -0.2]}>
      <mesh position={[0, 0, -0.1]}>
        <extrudeGeometry args={[createHexagonShape(3.0), { depth: 0.1, bevelEnabled: false }]} />
        <meshPhysicalMaterial color={backPlateColor} metalness={0.9} roughness={0.4} />
      </mesh>
      <mesh geometry={outerGeom} position={[0, 0, 0]}>
        <meshPhysicalMaterial color={baseColor} metalness={0.8} roughness={0.2} clearcoat={1.0} />
        <Edges scale={1.0} threshold={15} color="#00ffcc" />
      </mesh>
      <mesh geometry={innerGeom} position={[0, 0, 0.1]}>
        <meshStandardMaterial color="#00ffcc" emissive="#00ffcc" emissiveIntensity={1} />
      </mesh>
    </group>
  );
}

function LogoShield({ mouse, darkMode, scrollRef }: CoreProps) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  
  const shieldGeom = useMemo(() => new THREE.ExtrudeGeometry(createShieldShape(1.6, 1.8), { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 }), []);

  useFrame((state) => {
    if (!groupRef.current || !meshRef.current) return;
    const scrollY = scrollRef.current;
    
    const targetX = mouse.current.x * 0.4 + scrollY * 0.0003;
    const targetY = mouse.current.y * 0.4 - scrollY * 0.0008;
    
    groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, targetY, 0.05);
    groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, targetX, 0.05);
    groupRef.current.position.z = THREE.MathUtils.lerp(groupRef.current.position.z, 0.5 + scrollY * 0.002, 0.05);
    
    const material = meshRef.current.material as THREE.MeshStandardMaterial;
    material.emissiveIntensity = 0.8 + Math.sin(state.clock.elapsedTime * 2) * 0.4;
  });

  const shieldColor = darkMode ? '#031020' : '#f8fafc';
  const emissiveColor = darkMode ? '#004455' : '#88eecc';

  return (
    <group ref={groupRef} position={[0, 0, 0.5]}>
      <mesh ref={meshRef} geometry={shieldGeom}>
        <meshPhysicalMaterial color={shieldColor} emissive={emissiveColor} emissiveIntensity={1} metalness={0.9} roughness={0.1} clearcoat={1.0} />
        <Edges scale={1.0} threshold={15} color="#00ffcc" />
      </mesh>
    </group>
  );
}

function CircuitLines({ mouse, darkMode, scrollRef }: CoreProps) {
  const groupRef = useRef<THREE.Group>(null);
  
  const circuits = useMemo(() => {
    const lines = [];
    const pointsCount = 16;
    for (let i = 0; i < pointsCount; i++) {
      const angle = (Math.PI * 2 / pointsCount) * i;
      if (Math.abs(Math.sin(angle)) > 0.9) continue; // Skip straight up/down

      const innerRadius = 1.0;
      const midRadius = 1.6 + Math.random() * 0.4;
      const outerRadius = 2.2;
      
      const start = new THREE.Vector3(Math.cos(angle) * innerRadius, Math.sin(angle) * innerRadius, 0);
      const midAngle = angle + (Math.random() > 0.5 ? 0.2 : -0.2);
      const mid = new THREE.Vector3(Math.cos(midAngle) * midRadius, Math.sin(midAngle) * midRadius, 0);
      const end = new THREE.Vector3(Math.cos(midAngle) * outerRadius, Math.sin(midAngle) * outerRadius, 0);
      
      lines.push({ path: [start, mid, end], end });
    }
    return lines;
  }, []);

  useFrame((state) => {
    if (!groupRef.current) return;
    const scrollY = scrollRef.current;
    const targetX = mouse.current.x * 0.3 + scrollY * 0.00025;
    const targetY = mouse.current.y * 0.3 - scrollY * 0.0006;
    
    groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, targetY, 0.05);
    groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, targetX, 0.05);
    groupRef.current.position.z = THREE.MathUtils.lerp(groupRef.current.position.z, 0.2 + scrollY * 0.001, 0.05);
  });

  const lineColor = darkMode ? '#00ffcc' : '#00ddaa';

  return (
    <group ref={groupRef} position={[0, 0, 0.2]}>
      {circuits.map((circuit, i) => (
        <group key={i}>
          <Line points={circuit.path} color={lineColor} lineWidth={1.5} transparent opacity={0.6} />
          <mesh position={circuit.end} rotation={[0, 0, Math.PI / 4]}>
            <planeGeometry args={[0.08, 0.08]} />
            <meshBasicMaterial color={lineColor} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function BackgroundTopology({ darkMode }: { darkMode: boolean }) {
  const group = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (group.current) group.current.rotation.y = state.clock.elapsedTime * 0.02;
  });
  const color = darkMode ? '#005544' : '#88eedd';
  return (
    <group ref={group} position={[0, 0, -10]}>
      <mesh>
        <icosahedronGeometry args={[15, 2]} />
        <meshBasicMaterial color={color} wireframe transparent opacity={0.05} />
      </mesh>
    </group>
  );
}

export function PhishtraCoreScene({ darkMode }: { darkMode: boolean }) {
  const mouse = useRef({ x: 0, y: 0 });
  const scrollRef = useRef(0);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      mouse.current = {
        x: (e.clientX / window.innerWidth) * 2 - 1,
        y: -(e.clientY / window.innerHeight) * 2 + 1,
      };
    };
    const handleScroll = () => {
      scrollRef.current = window.scrollY;
    };
    
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('scroll', handleScroll);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  return (
    <group>
      <ambientLight intensity={darkMode ? 0.4 : 0.8} />
      <directionalLight position={[5, 10, 5]} intensity={darkMode ? 2 : 3} color="#ffffff" />
      <directionalLight position={[-5, -10, -5]} intensity={darkMode ? 0.5 : 1} color="#00ffcc" />
      <pointLight position={[0, 0, 2]} intensity={darkMode ? 2 : 1.5} color="#00ffcc" distance={10} />
      
      <Float speed={1.5} rotationIntensity={0.05} floatIntensity={0.2}>
        <LogoOuterHexagon mouse={mouse} darkMode={darkMode} scrollRef={scrollRef} />
        <CircuitLines mouse={mouse} darkMode={darkMode} scrollRef={scrollRef} />
        <LogoShield mouse={mouse} darkMode={darkMode} scrollRef={scrollRef} />
      </Float>
      
      <BackgroundTopology darkMode={darkMode} />
    </group>
  );
}

export default function PhishtraCoreCanvas() {
  const [darkMode, setDarkMode] = useState(document.documentElement.classList.contains('dark'));
  
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setDarkMode(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', zIndex: -1, pointerEvents: 'none' }}>
      <Canvas camera={{ position: [0, 0, 8], fov: 45 }} dpr={[1, 2]}>
        <PhishtraCoreScene darkMode={darkMode} />
        <EffectComposer disableNormalPass>
          <Bloom luminanceThreshold={0.2} mipmapBlur intensity={1.5} />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
