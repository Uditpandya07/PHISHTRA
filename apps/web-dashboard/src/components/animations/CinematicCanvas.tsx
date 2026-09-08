import { useRef, useMemo, useEffect, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useScroll } from 'framer-motion';

const PARTICLE_COUNT = 6000;

function createTextParticles(text: string): Float32Array {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Float32Array(PARTICLE_COUNT * 3);

  canvas.width = 800;
  canvas.height = 400;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.font = '900 120px "Cabinet Grotesk", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const positions = [];

  for (let y = 0; y < canvas.height; y += 4) {
    for (let x = 0; x < canvas.width; x += 4) {
      const idx = (y * canvas.width + x) * 4;
      // check red channel
      if (imgData[idx] > 128) {
        positions.push({
          x: (x - canvas.width / 2) * 0.05,
          y: -(y - canvas.height / 2) * 0.05,
          z: (Math.random() - 0.5) * 2
        });
      }
    }
  }

  const finalPositions = new Float32Array(PARTICLE_COUNT * 3);
  if (positions.length > 0) {
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const pos = positions[i % positions.length];
      finalPositions[i * 3] = pos.x;
      finalPositions[i * 3 + 1] = pos.y;
      finalPositions[i * 3 + 2] = pos.z;
    }
  }
  return finalPositions;
}

function createSphereParticles(radius: number): Float32Array {
  const points = new Float32Array(PARTICLE_COUNT * 3);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const r = radius * Math.cbrt(Math.random());
    const theta = 2 * Math.PI * Math.random();
    const phi = Math.acos(2 * Math.random() - 1);
    points[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    points[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    points[i * 3 + 2] = r * Math.cos(phi);
  }
  return points;
}

function createTunnelParticles(radius: number, length: number): Float32Array {
  const points = new Float32Array(PARTICLE_COUNT * 3);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const theta = 2 * Math.PI * Math.random();
    const r = radius + (Math.random() - 0.5) * 2;
    points[i * 3] = r * Math.cos(theta);
    points[i * 3 + 1] = r * Math.sin(theta);
    points[i * 3 + 2] = (Math.random() - 0.5) * length;
  }
  return points;
}

function MorphingParticles() {
  const ref = useRef<THREE.Points>(null!);
  
  // States
  const chaosState = useMemo(() => createSphereParticles(25), []);
  const logoState = useMemo(() => createTextParticles('PHISHTRA'), []);
  const tunnelState = useMemo(() => createTunnelParticles(15, 100), []);
  
  const currentPositions = useRef(new Float32Array(chaosState));
  const mouse = useRef(new THREE.Vector2());
  
  const { scrollY } = useScroll();

  useFrame((state) => {
    if (!ref.current) return;
    
    const scroll = scrollY.get();
    const vh = window.innerHeight || 800;
    
    // 3-State Machine
    const isLogo = scroll > (vh * 0.2) && scroll < (vh * 1.5);
    const isTunnel = scroll >= (vh * 1.5);
    
    let targetState = isTunnel ? tunnelState : (isLogo ? logoState : chaosState);
    let lerpFactor = isLogo ? 0.08 : (isTunnel ? 0.05 : 0.03);

    // Interpolate positions
    const positions = ref.current.geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < PARTICLE_COUNT * 3; i++) {
      currentPositions.current[i] += (targetState[i] - currentPositions.current[i]) * lerpFactor;
      
      // Add slight noise based on time
      const noise = Math.sin(state.clock.elapsedTime * 2 + i) * 0.02;
      positions[i] = currentPositions.current[i] + noise;
    }
    ref.current.geometry.attributes.position.needsUpdate = true;

    // Subtle rotation based on mouse and time
    mouse.current.lerp(state.pointer, 0.05);
    
    if (isTunnel) {
      ref.current.rotation.y = 0;
      ref.current.rotation.x = 0;
      // Fly through tunnel
      ref.current.position.z = (state.clock.elapsedTime * 20) % 50;
      ref.current.position.y = 0;
    } else if (isLogo) {
      ref.current.rotation.y = mouse.current.x * 0.3;
      ref.current.rotation.x = -mouse.current.y * 0.3;
      ref.current.position.y = Math.sin(state.clock.elapsedTime) * 0.5;
      ref.current.position.z = 0;
    } else {
      ref.current.rotation.y = state.clock.elapsedTime * 0.1;
      ref.current.rotation.x = state.clock.elapsedTime * 0.05;
      ref.current.position.z = 0;
      ref.current.position.y = 0;
    }
  });

  return (
    <points ref={ref} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={PARTICLE_COUNT}
          array={chaosState}
          itemSize={3}
          args={[chaosState, 3]}
        />
      </bufferGeometry>
      <pointsMaterial
        transparent
        color="#00f0ff"
        size={0.08}
        sizeAttenuation={true}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

export default function CinematicCanvas() {
  const [theme, setTheme] = useState('dark');

  useEffect(() => {
    setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    const observer = new MutationObserver(() => {
      setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const isLight = theme === 'light';

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 0, background: 'var(--bg-base)', pointerEvents: 'none' }}>
      <Canvas camera={{ position: [0, 0, 30], fov: 60 }} style={{ opacity: isLight ? 0.5 : 0.8 }}>
        <fog attach="fog" args={[isLight ? '#fafafa' : '#02040a', 15, 45]} />
        <MorphingParticles />
      </Canvas>
    </div>
  );
}
