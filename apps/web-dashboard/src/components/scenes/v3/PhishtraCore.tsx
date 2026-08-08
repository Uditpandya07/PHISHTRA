import { useRef, useMemo, useEffect, useState, Suspense } from 'react';
import { useFrame, Canvas } from '@react-three/fiber';
import { Float, Edges, useTexture, Html } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer, Bloom } from '@react-three/postprocessing';

/* ============================================================
   COLOR CONSTANTS (STEALTH OBSIDIAN CYBER CORE)
   ============================================================ */

const START_ANGLE = Math.PI / 2; // Top vertex straight up
const ELECTRIC_CYAN = '#00f0ff';
const ULTRA_VIOLET = '#7928ca';
const VOID_BG_DARK = '#02040a';

/* ============================================================
   SHAPE GENERATORS (OFFICIAL PHISHTRA LOGO FRAME)
   ============================================================ */

function getHexagonVertices(radius: number, startAngle = START_ANGLE) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = startAngle + (Math.PI / 3) * i;
    pts.push(new THREE.Vector2(radius * Math.cos(angle), radius * Math.sin(angle)));
  }
  return pts;
}

function createHexagonBorderShape(outerRadius: number, thickness: number, startAngle = START_ANGLE) {
  const outer = getHexagonVertices(outerRadius, startAngle);
  const inner = getHexagonVertices(outerRadius - thickness, startAngle);
  const shape = new THREE.Shape(outer);
  shape.holes.push(new THREE.Path(inner));
  return shape;
}

function createBeamShape(innerRadius: number, outerRadius: number, innerWidth: number, outerWidth: number) {
  const hi = innerWidth / 2;
  const ho = outerWidth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hi, innerRadius);
  shape.lineTo(hi, innerRadius);
  shape.lineTo(ho, outerRadius);
  shape.lineTo(-ho, outerRadius);
  shape.closePath();
  return shape;
}

/* ============================================================
   PROPS INTERFACE
   ============================================================ */

interface CoreProps {
  mouse: React.MutableRefObject<{ x: number; y: number }>;
  darkMode: boolean;
  scrollRef: React.MutableRefObject<number>;
  pulseRef: React.MutableRefObject<number>;
}

/* ============================================================
   EXACT BRANDING EMBLEM (LOADS /phishtra-icon-only.png)
   ============================================================ */

function BrandingLogoEmblem({ pulseRef }: { pulseRef: React.MutableRefObject<number> }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const texture = useTexture('/phishtra-android-icon.png');

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    const pulse = pulseRef.current;
    const pulseBoost = Math.max(0, pulse);

    if (meshRef.current) {
      const mat = meshRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.5 + Math.sin(time * 2.2) * 0.15 + pulseBoost * 1.5;
    }
  });

  return (
    <group position={[0, 0, 0.15]}>
      {/* 3D Illuminated Emblem Disc with Branding Logo Texture */}
      <mesh ref={meshRef} position={[0, 0, 0]}>
        <planeGeometry args={[4.2, 4.2]} />
        <meshStandardMaterial
          map={texture}
          transparent={true}
          emissive={ELECTRIC_CYAN}
          emissiveMap={texture}
          emissiveIntensity={0.6}
          roughness={0.15}
          metalness={0.8}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

/* ============================================================
   LAYER 1 & 2: HIGH-CONTRAST METALLIC PHISHTRA CORE LOGO FRAME
   ============================================================ */

function PhishtraCoreLogoFrame({ mouse, darkMode, scrollRef, pulseRef }: CoreProps) {
  const outerGroupRef = useRef<THREE.Group>(null);
  const innerGroupRef = useRef<THREE.Group>(null);
  const outerMatRef = useRef<THREE.MeshPhysicalMaterial>(null);

  const EXTRUDE_OUTER = useMemo(() => ({ depth: 0.38, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3 }), []);
  const EXTRUDE_INNER = useMemo(() => ({ depth: 0.28, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }), []);
  const EXTRUDE_CORE = useMemo(() => ({ depth: 0.32, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }), []);

  const outerHexGeo = useMemo(() => new THREE.ExtrudeGeometry(createHexagonBorderShape(3.2, 0.35, START_ANGLE), EXTRUDE_OUTER), [EXTRUDE_OUTER]);
  const innerHexGeo = useMemo(() => new THREE.ExtrudeGeometry(createHexagonBorderShape(2.5, 0.15, START_ANGLE), EXTRUDE_INNER), [EXTRUDE_INNER]);
  const beamGeo = useMemo(() => new THREE.ExtrudeGeometry(createBeamShape(0.55, 2.35, 0.4, 0.22), EXTRUDE_CORE), [EXTRUDE_CORE]);

  const beamAngles = useMemo(() => [1, 3, 5].map((i) => START_ANGLE + (Math.PI / 3) * i), []);

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    const scrollY = scrollRef.current;
    const pulse = pulseRef.current;

    // Smooth Mouse Tilt & Parallax Tracking
    const targetRotX = mouse.current.y * 0.28 - scrollY * 0.0003;
    const targetRotY = mouse.current.x * 0.28 + scrollY * 0.0003;

    if (outerGroupRef.current) {
      outerGroupRef.current.rotation.x = THREE.MathUtils.lerp(outerGroupRef.current.rotation.x, targetRotX, 0.06);
      outerGroupRef.current.rotation.y = THREE.MathUtils.lerp(outerGroupRef.current.rotation.y, targetRotY, 0.06);
      outerGroupRef.current.position.z = THREE.MathUtils.lerp(outerGroupRef.current.position.z, -0.6 - scrollY * 0.001, 0.06);
    }

    if (innerGroupRef.current) {
      innerGroupRef.current.rotation.x = THREE.MathUtils.lerp(innerGroupRef.current.rotation.x, targetRotX * 1.2, 0.08);
      innerGroupRef.current.rotation.y = THREE.MathUtils.lerp(innerGroupRef.current.rotation.y, targetRotY * 1.2, 0.08);
      innerGroupRef.current.position.z = THREE.MathUtils.lerp(innerGroupRef.current.position.z, -0.2 + scrollY * 0.0015, 0.08);
    }

    if (pulseRef.current > 0) pulseRef.current *= 0.92;
    const pulseBoost = Math.max(0, pulse);
    const baseEmissive = 0.15 + Math.sin(time * 2.0) * 0.05 + pulseBoost * 0.8;

    if (outerMatRef.current) {
      outerMatRef.current.emissiveIntensity = baseEmissive;
    }
  });

  const baseMetalColor = darkMode ? '#040b16' : '#d1d5db';
  const emissiveColor = darkMode ? '#003d4d' : '#006655';

  return (
    <>
      {/* Outer Hexagon Frame - Dark Stealth Metallic */}
      <group ref={outerGroupRef} position={[0, 0, -0.6]}>
        <mesh geometry={outerHexGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            ref={outerMatRef}
            color={baseMetalColor}
            emissive={emissiveColor}
            emissiveIntensity={0.2}
            metalness={0.98}
            roughness={0.2}
            clearcoat={0.9}
            clearcoatRoughness={0.1}
          />
          <Edges scale={1.001} color={ELECTRIC_CYAN} threshold={15} />
        </mesh>
      </group>

      {/* Floating Inner Shield & Y-Beams */}
      <group ref={innerGroupRef} position={[0, 0, -0.2]}>
        <mesh geometry={innerHexGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color={baseMetalColor}
            emissive={emissiveColor}
            emissiveIntensity={0.25}
            metalness={0.98}
            roughness={0.15}
            clearcoat={1.0}
          />
          <Edges scale={1.001} color={ELECTRIC_CYAN} threshold={15} />
        </mesh>

        {/* 3 Y-Beams */}
        {beamAngles.map((angle, i) => (
          <mesh
            key={i}
            geometry={beamGeo}
            rotation={[0, 0, angle - Math.PI / 2]}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              color={baseMetalColor}
              emissive={emissiveColor}
              emissiveIntensity={0.3}
              metalness={0.95}
              roughness={0.15}
            />
            <Edges scale={1.001} color={ELECTRIC_CYAN} threshold={15} />
          </mesh>
        ))}
      </group>

      {/* Exact Phishtra Branding Emblem Texture */}
      <Suspense fallback={null}>
        <BrandingLogoEmblem pulseRef={pulseRef} />
      </Suspense>
    </>
  );
}

/* ============================================================
   LAYER 3: SUBTLE FLOATING RADAR RINGS
   ============================================================ */

function FloatingRadarRings({ mouse }: { mouse: React.MutableRefObject<{ x: number; y: number }> }) {
  const radarGroupRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Group>(null);
  const ring2Ref = useRef<THREE.Group>(null);

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    if (radarGroupRef.current) {
      radarGroupRef.current.rotation.x = mouse.current.y * 0.1 + Math.sin(time * 0.4) * 0.04;
      radarGroupRef.current.rotation.y = mouse.current.x * 0.1 + time * 0.05;
    }
    if (ring1Ref.current) ring1Ref.current.rotation.z = time * 0.25;
    if (ring2Ref.current) ring2Ref.current.rotation.z = -time * 0.4;
  });

  return (
    <group ref={radarGroupRef} position={[0, 0, -1.5]}>
      {/* Outer Thin Radar Ring */}
      <group ref={ring1Ref} rotation={[Math.PI / 3, 0, 0]}>
        <mesh>
          <torusGeometry args={[4.8, 0.012, 16, 100]} />
          <meshBasicMaterial color={ELECTRIC_CYAN} transparent opacity={0.25} />
        </mesh>
        <mesh position={[4.8, 0, 0]}>
          <sphereGeometry args={[0.06, 16, 16]} />
          <meshBasicMaterial color={ELECTRIC_CYAN} />
        </mesh>
      </group>

      {/* Inner Tilted Ring */}
      <group ref={ring2Ref} rotation={[-Math.PI / 4, Math.PI / 6, 0]}>
        <mesh>
          <torusGeometry args={[3.8, 0.01, 16, 100]} />
          <meshBasicMaterial color={ULTRA_VIOLET} transparent opacity={0.3} />
        </mesh>
        <mesh position={[-3.8, 0, 0]}>
          <sphereGeometry args={[0.05, 16, 16]} />
          <meshBasicMaterial color={ULTRA_VIOLET} />
        </mesh>
      </group>
    </group>
  );
}

/* ============================================================
   LAYER 4: SUBTLE LASER DATA STREAMS
   ============================================================ */

function LaserDataStreams({ darkMode }: { darkMode: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const nodesRef = useRef<THREE.Group>(null);

  const streams = useMemo(() => {
    const items = [];
    for (let i = 0; i < 6; i++) {
      const angle = START_ANGLE + (Math.PI / 3) * i;
      const start = new THREE.Vector3(Math.cos(angle) * 3.2, Math.sin(angle) * 3.2, -0.4);
      const mid = new THREE.Vector3(Math.cos(angle + 0.2) * 5.2, Math.sin(angle + 0.2) * 5.2, -1.0);
      const end = new THREE.Vector3(Math.cos(angle + 0.2) * 8.0, Math.sin(angle + 0.2) * 8.0, -2.0);
      
      const curve = new THREE.CatmullRomCurve3([start, mid, end]);
      items.push({ curve, start, end });
    }
    return items;
  }, []);

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    if (nodesRef.current) {
      nodesRef.current.children.forEach((child, i) => {
        const progress = (time * 0.3 + i * 0.16) % 1.0;
        const pt = streams[i % 6].curve.getPoint(progress);
        child.position.copy(pt);
      });
    }
  });

  const laserColor = darkMode ? ELECTRIC_CYAN : '#00aa88';

  return (
    <group ref={groupRef} position={[0, 0, 0]}>
      {/* 3D Laser Tubes */}
      {streams.map((s, idx) => (
        <mesh key={idx}>
          <tubeGeometry args={[s.curve, 32, 0.012, 8, false]} />
          <meshBasicMaterial color={laserColor} transparent opacity={0.2} />
        </mesh>
      ))}

      {/* Traveling Energy Packets */}
      <group ref={nodesRef}>
        {streams.map((_, idx) => (
          <mesh key={idx}>
            <sphereGeometry args={[0.06, 16, 16]} />
            <meshBasicMaterial color={ELECTRIC_CYAN} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/* ============================================================
   LAYER 5 & 6: TACTICAL PARTICLE VOID & CYBER GRID
   ============================================================ */

function TacticalParticleVoid({ darkMode }: { darkMode: boolean }) {
  const particlesRef = useRef<THREE.Points>(null);

  const { positions, colors } = useMemo(() => {
    const count = 220;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);

    const cyanColor = new THREE.Color(ELECTRIC_CYAN);
    const purpleColor = new THREE.Color(ULTRA_VIOLET);

    for (let i = 0; i < count; i++) {
      const radius = 2.0 + Math.random() * 8.0;
      const angle = Math.random() * Math.PI * 2;
      const z = (Math.random() - 0.5) * 8;

      pos[i * 3] = Math.cos(angle) * radius;
      pos[i * 3 + 1] = Math.sin(angle) * radius;
      pos[i * 3 + 2] = z;

      const mixed = cyanColor.clone().lerp(purpleColor, Math.random());
      col[i * 3] = mixed.r;
      col[i * 3 + 1] = mixed.g;
      col[i * 3 + 2] = mixed.b;
    }
    return { positions: pos, colors: col };
  }, []);

  useFrame((state) => {
    if (particlesRef.current) {
      particlesRef.current.rotation.z = state.clock.elapsedTime * 0.03;
    }
  });

  return (
    <points ref={particlesRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.045} vertexColors transparent opacity={darkMode ? 0.5 : 0.3} sizeAttenuation />
    </points>
  );
}



/* ============================================================
   MAIN SCENE & CONTAINER (WITH SCROLL-TO-3D MORPHING)
   ============================================================ */

export function PhishtraCoreScene({ darkMode }: { darkMode: boolean }) {
  const mouse = useRef({ x: 0, y: 0 });
  const scrollRef = useRef(0);
  const pulseRef = useRef(0);
  const coreGroupRef = useRef<THREE.Group>(null);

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

    const handlePulse = () => {
      pulseRef.current = 1.0;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('scroll', handleScroll);
    window.addEventListener('phishtra-pulse', handlePulse);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('phishtra-pulse', handlePulse);
    };
  }, []);

  useFrame(() => {
    if (!coreGroupRef.current) return;
    const scrollY = scrollRef.current;
    
    // Smooth GSAP / Math lerp position & rotation based on scroll fraction
    const targetX = Math.max(0, 2.0 - scrollY * 0.003);
    const targetY = -scrollY * 0.0005;
    const targetRotZ = scrollY * 0.0004;

    coreGroupRef.current.position.x = THREE.MathUtils.lerp(coreGroupRef.current.position.x, targetX, 0.08);
    coreGroupRef.current.position.y = THREE.MathUtils.lerp(coreGroupRef.current.position.y, targetY, 0.08);
    coreGroupRef.current.rotation.z = THREE.MathUtils.lerp(coreGroupRef.current.rotation.z, targetRotZ, 0.08);
  });

  const fogColor = darkMode ? VOID_BG_DARK : '#f4f4f5'; // Matches --bg-base

  return (
    <group>
      {/* Volumetric Distance Fog */}
      <fogExp2 attach="fog" args={[fogColor, darkMode ? 0.04 : 0.02]} />

      {/* Controlled Lighting */}
      <ambientLight intensity={darkMode ? 0.3 : 1.2} color={darkMode ? "#050e1a" : "#ffffff"} />
      <directionalLight position={[5, 10, 5]} intensity={darkMode ? 1.2 : 2.5} color="#ffffff" />
      <directionalLight position={[-5, -10, -5]} intensity={darkMode ? 0.4 : 1.0} color={ELECTRIC_CYAN} />
      <pointLight position={[2, 0, 3]} intensity={darkMode ? 0.6 : 1.5} color={ELECTRIC_CYAN} distance={14} />

      <group ref={coreGroupRef} position={[2.0, 0, 0]}>
        <Float speed={1.5} rotationIntensity={0.03} floatIntensity={0.1}>
          <PhishtraCoreLogoFrame mouse={mouse} darkMode={darkMode} scrollRef={scrollRef} pulseRef={pulseRef} />
          <LaserDataStreams darkMode={darkMode} />
          <FloatingRadarRings mouse={mouse} />
          <TacticalParticleVoid darkMode={darkMode} />
        </Float>
      </group>


    </group>
  );
}

function CoreLoader() {
  return (
    <Html center>
      <div style={{ 
        color: ELECTRIC_CYAN, 
        fontFamily: 'var(--font-mono)', 
        fontSize: '12px', 
        letterSpacing: '4px', 
        whiteSpace: 'nowrap',
        textShadow: `0 0 10px ${ELECTRIC_CYAN}`,
        background: 'rgba(0,0,0,0.5)',
        padding: '12px 24px',
        border: `1px solid rgba(0, 240, 255, 0.2)`,
        borderRadius: '8px',
        backdropFilter: 'blur(10px)'
      }}>
        [ INITIALIZING CYBER CORE ]
      </div>
    </Html>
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
      <Canvas camera={{ position: [0, 0, 9.0], fov: 45 }} dpr={[1, 2]}>
        <Suspense fallback={<CoreLoader />}>
          <PhishtraCoreScene darkMode={darkMode} />
          <EffectComposer>
            <Bloom luminanceThreshold={0.75} mipmapBlur intensity={0.4} />
          </EffectComposer>
        </Suspense>
      </Canvas>
    </div>
  );
}
