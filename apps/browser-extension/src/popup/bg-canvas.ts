/**
 * Popup background canvas — isolated particle network effect.
 *
 * This script creates a subtle particle network animation
 * behind the popup content. It is completely isolated from
 * the popup business logic (index.ts) — it only renders to
 * a <canvas> element and never touches the DOM structure.
 *
 * Performance: Uses requestAnimationFrame with automatic pause when
 * the document is not visible (Page Visibility API).
 */

(function popupBgCanvas(): void {
  const canvas = document.getElementById('bg-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // ── Configuration ────────────────────────────────────────────────────

  const PARTICLE_COUNT = 30; // Fewer particles for the small popup window
  const CONNECTION_DISTANCE = 80;
  const PARTICLE_SPEED = 0.3;
  const MOUSE_ATTRACT_RADIUS = 100;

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
        radius: Math.random() * 1.5 + 1,
        opacity: Math.random() * 0.4 + 0.1,
      });
    }
  }

  function draw(): void {
    if (!ctx || !canvas) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const w = canvas.width;
    const h = canvas.height;

    // Check body theme class dynamically — Electric Purple and Forest Emerald
    const isLight = document.body.classList.contains('light-theme');
    const color = isLight ? { r: 45, g: 106, b: 79 } : { r: 134, g: 59, b: 255 };

    // Update and draw particles
    for (const p of particles) {
      // Mouse attraction
      const dx = mouseX - p.x;
      const dy = mouseY - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < MOUSE_ATTRACT_RADIUS && dist > 0) {
        const force = (MOUSE_ATTRACT_RADIUS - dist) / MOUSE_ATTRACT_RADIUS * 0.01;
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
          const alpha = (1 - dist / CONNECTION_DISTANCE) * 0.1;
          ctx.beginPath();
          ctx.moveTo(pi.x, pi.y);
          ctx.lineTo(pj.x, pj.y);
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
    // Get mouse position relative to popup body
    const rect = canvas!.getBoundingClientRect();
    mouseX = e.clientX - rect.left;
    mouseY = e.clientY - rect.top;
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
