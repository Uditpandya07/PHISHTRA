import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function ParticleField() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Setup scene
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 10);
    camera.position.z = 2;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerRef.current.appendChild(renderer.domElement);

    // Particles
    const isMobile = window.innerWidth < 768;
    const PARTICLE_COUNT = isMobile ? 300 : 800;
    
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const phases = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      // Random position in a 10x6x3 box
      positions[i * 3] = (Math.random() - 0.5) * 10;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 6;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 3;
      
      sizes[i] = Math.random() * 0.01 + 0.008; // 0.008 to 0.018
      phases[i] = Math.random() * Math.PI * 2;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('phase', new THREE.BufferAttribute(phases, 1));

    // Custom shader material for sizing
    const material = new THREE.PointsMaterial({
      color: 0x00d2ff, // cyan
      size: 0.015,
      transparent: true,
      opacity: 0.6,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
    });

    const particles = new THREE.Points(geometry, material);
    scene.add(particles);

    // Mouse interaction
    const mouse = new THREE.Vector2();
    let targetMouse = new THREE.Vector2();

    const onMouseMove = (event: MouseEvent) => {
      targetMouse.x = (event.clientX / window.innerWidth) * 2 - 1;
      targetMouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener('mousemove', onMouseMove);

    // Scroll interaction
    let scrollY = 0;
    let targetScrollY = 0;
    const onScroll = () => {
      targetScrollY = window.scrollY;
    };
    window.addEventListener('scroll', onScroll);

    // Resize
    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    // Animation loop
    let time = 0;
    let animationFrameId: number;

    const animate = () => {
      time += 0.01;
      
      // Interpolate mouse and scroll for smooth movement
      mouse.x += (targetMouse.x - mouse.x) * 0.1;
      mouse.y += (targetMouse.y - mouse.y) * 0.1;
      scrollY += (targetScrollY - scrollY) * 0.05;

      // Camera parallax on scroll
      camera.position.y = -(scrollY * 0.001);
      
      const positions = particles.geometry.attributes.position.array as Float32Array;
      const phases = particles.geometry.attributes.phase.array as Float32Array;

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        
        // Drift up
        positions[i3 + 1] += 0.001;
        if (positions[i3 + 1] > 3) {
          positions[i3 + 1] = -3;
        }

        // Sine lateral drift
        positions[i3] += Math.sin(time + phases[i]) * 0.0002;

        // Mouse repulsion
        // Convert screen mouse to approx world space
        const worldMouseX = mouse.x * 5;
        const worldMouseY = mouse.y * 3;
        
        const dx = positions[i3] - worldMouseX;
        const dy = positions[i3 + 1] - worldMouseY;
        const distSq = dx * dx + dy * dy;
        
        if (distSq < 2.25) { // 1.5 radius squared
          const dist = Math.sqrt(distSq);
          const force = 0.003 / (dist + 0.1);
          positions[i3] += (dx / dist) * force;
          positions[i3 + 1] += (dy / dist) * force;
        }
      }
      
      particles.geometry.attributes.position.needsUpdate = true;
      renderer.render(scene, camera);
      animationFrameId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(animationFrameId);
      
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      
      if (containerRef.current) {
        containerRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div 
      ref={containerRef} 
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        zIndex: 1,
        pointerEvents: 'none',
        opacity: 0.8
      }}
    />
  );
}
