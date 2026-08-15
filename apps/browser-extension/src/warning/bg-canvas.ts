/**
 * Warning page background canvas — isolated particle network effect.
 *
 * This script creates a visually striking particle network animation
 * behind the warning page content. It is completely isolated from
 * the warning page business logic (index.ts) — it only renders to
 * a <canvas> element and never touches the DOM structure.
 *
 * Performance: Uses requestAnimationFrame with automatic pause when
 * the document is not visible (Page Visibility API).
 */

(function warningBgCanvas(): void {
  const canvas = document.getElementById('bg-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // ── Configuration ────────────────────────────────────────────────────

  const PARTICLE_COUNT = 60;
  const CONNECTION_DISTANCE = 140;
  const PARTICLE_SPEED = 0.4;
  const MOUSE_ATTRACT_RADIUS = 200;

  // Risk-level color detection from body style background
  function getRiskColor(): { r: number; g: number; b: number } {
    const bg = document.body.style.background || '';

    if (bg.includes('f5dcd9') || bg.includes('245, 220, 217')) {
      return { r: 220, g: 38, b: 38 }; // Critical (Deep red)
    }
    if (bg.includes('fce8e6') || bg.includes('252, 232, 230')) {
      return { r: 225, g: 29, b: 72 }; // High (Rose)
    }
    if (bg.includes('fef0d9') || bg.includes('254, 240, 217')) {
      return { r: 245, g: 158, b: 11 }; // Medium (Amber)
    }
    if (bg.includes('e0ebe8') || bg.includes('224, 235, 232')) {
      return { r: 16, g: 185, b: 129 }; // Low (Teal/Green)
    }
    if (bg.includes('e6f4ea') || bg.includes('230, 244, 234')) {
      return { r: 16, g: 185, b: 129 }; // Safe (Green)
    }
    // Default: cyan/blue for safe/loading states
    return { r: 6, g: 182, b: 212 };
  }

  // ── Particle System ──────────────────────────────────────────────────

  interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
    opacity: number;
  }

  let particles: Particle[] = [];
  let mouseX = -1000;
  let mouseY = -1000;
  let animationId = 0;
  let isVisible = true;

  function resize(): void {
    canvas!.width = window.innerWidth;
    canvas!.height = window.innerHeight;
  }

  function createParticles(): void {
    particles = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      particles.push({
        x: Math.random() * canvas!.width,
        y: Math.random() * canvas!.height,
        vx: (Math.random() - 0.5) * PARTICLE_SPEED * 2,
        vy: (Math.random() - 0.5) * PARTICLE_SPEED * 2,
        radius: Math.random() * 2.5 + 1,
        opacity: Math.random() * 0.5 + 0.2,
      });
    }
  }

  function draw(): void {
    if (!ctx || !canvas) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const color = getRiskColor();
    const w = canvas.width;
    const h = canvas.height;

    // Update and draw particles
    for (const p of particles) {
      // Mouse attraction
      const dx = mouseX - p.x;
      const dy = mouseY - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < MOUSE_ATTRACT_RADIUS && dist > 0) {
        const force = (MOUSE_ATTRACT_RADIUS - dist) / MOUSE_ATTRACT_RADIUS * 0.02;
        p.vx += dx / dist * force;
        p.vy += dy / dist * force;
      }

      // Damping
      p.vx *= 0.99;
      p.vy *= 0.99;

      // Move
      p.x += p.vx;
      p.y += p.vy;

      // Wrap around edges
      if (p.x < 0) p.x = w;
      if (p.x > w) p.x = 0;
      if (p.y < 0) p.y = h;
      if (p.y > h) p.y = 0;

      // Draw particle
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${p.opacity})`;
      ctx.fill();
    }

    // Draw connections
    for (let i = 0; i < particles.length; i++) {
      const pi = particles[i];
      if (!pi) continue;
      for (let j = i + 1; j < particles.length; j++) {
        const pj = particles[j];
        if (!pj) continue;
        const dx = pi.x - pj.x;
        const dy = pi.y - pj.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < CONNECTION_DISTANCE) {
          const alpha = (1 - dist / CONNECTION_DISTANCE) * 0.15;
          ctx.beginPath();
          ctx.moveTo(pi.x, pi.y);
          ctx.lineTo(pj.x, pj.y);
          ctx.strokeStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha})`;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }

    // Draw mouse connections
    if (mouseX > 0 && mouseY > 0) {
      for (const p of particles) {
        const dx = mouseX - p.x;
        const dy = mouseY - p.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < MOUSE_ATTRACT_RADIUS) {
          const alpha = (1 - dist / MOUSE_ATTRACT_RADIUS) * 0.25;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(mouseX, mouseY);
          ctx.strokeStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha})`;
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
    }
  }

  function loop(): void {
    if (!isVisible) return;
    draw();
    animationId = requestAnimationFrame(loop);
  }

  // ── Event Listeners ──────────────────────────────────────────────────

  window.addEventListener('resize', () => {
    resize();
    createParticles();
  });

  document.addEventListener('mousemove', (e: MouseEvent) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
  });

  document.addEventListener('mouseleave', () => {
    mouseX = -1000;
    mouseY = -1000;
  });

  // Page Visibility API — pause when tab is hidden
  document.addEventListener('visibilitychange', () => {
    isVisible = !document.hidden;
    if (isVisible) {
      loop();
    } else {
      cancelAnimationFrame(animationId);
    }
  });

  // Respect prefers-reduced-motion
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (motionQuery.matches) {
    // Draw once and stop
    resize();
    createParticles();
    draw();
    return;
  }

  // ── Initialize ───────────────────────────────────────────────────────

  resize();
  createParticles();
  loop();
})();
