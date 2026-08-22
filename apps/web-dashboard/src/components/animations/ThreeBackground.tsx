import { useRef, useMemo, useState, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Points, PointMaterial } from '@react-three/drei';
import * as THREE from 'three';

function ParticleNetwork() {
  const ref = useRef<THREE.Points>(null!);
  const [hovered, setHovered] = useState(false);
  const mouse = useRef(new THREE.Vector2());

  // Generate random points in a sphere
  const sphere = useMemo(() => {
    const points = new Float32Array(3000 * 3);
    for (let i = 0; i < 3000; i++) {
      const radius = 25;
      const theta = 2 * Math.PI * Math.random();
      const phi = Math.acos(2 * Math.random() - 1);
      
      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.sin(phi) * Math.sin(theta);
      const z = radius * Math.cos(phi);
      
      points[i * 3] = x;
      points[i * 3 + 1] = y;
      points[i * 3 + 2] = z;
    }
    return points;
  }, []);

  useFrame((state) => {
    if (ref.current) {
      ref.current.rotation.x = state.clock.elapsedTime * 0.05;
      ref.current.rotation.y = state.clock.elapsedTime * 0.08;
      
      // Interactive subtle movement
      mouse.current.lerp(state.pointer, 0.05);
      ref.current.position.x = mouse.current.x * 2;
      ref.current.position.y = mouse.current.y * 2;
    }
  });

  return (
    <Points
      ref={ref}
      positions={sphere}
      stride={3}
      frustumCulled={false}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      <PointMaterial
        transparent
        color={hovered ? "#00f0ff" : "#7928ca"}
        size={0.06}
        sizeAttenuation={true}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </Points>
  );
}

export default function ThreeBackground() {
  const [theme, setTheme] = useState('dark');

  useEffect(() => {
    // Basic theme listener to adjust fog if needed
    const observer = new MutationObserver(() => {
      setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    return () => observer.disconnect();
  }, []);

  const isLight = theme === 'light';

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 0, background: 'var(--bg-base)', pointerEvents: 'none' }}>
      <Canvas camera={{ position: [0, 0, 30], fov: 60 }} style={{ opacity: isLight ? 0.3 : 0.6 }}>
        <fog attach="fog" args={[isLight ? '#fafafa' : '#02040a', 20, 40]} />
        <ParticleNetwork />
      </Canvas>
    </div>
  );
}
