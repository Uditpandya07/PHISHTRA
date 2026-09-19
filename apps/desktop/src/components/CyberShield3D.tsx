import { useEffect, useRef } from "react";

interface CyberShield3DProps {
  status?: "safe" | "scanning" | "warning" | "danger";
  size?: number;
}

export default function CyberShield3D({ status = "safe", size = 260 }: CyberShield3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let angle = 0;

    const colorConfig = {
      safe: { primary: "#10b981", glow: "rgba(16, 185, 129, 0.4)", secondary: "#06b6d4" },
      scanning: { primary: "#06b6d4", glow: "rgba(6, 182, 212, 0.6)", secondary: "#3b82f6" },
      warning: { primary: "#f59e0b", glow: "rgba(245, 158, 11, 0.5)", secondary: "#d97706" },
      danger: { primary: "#ef4444", glow: "rgba(239, 68, 68, 0.7)", secondary: "#dc2626" },
    }[status];

    const particles: { x: number; y: number; size: number; speed: number; opacity: number }[] = [];
    for (let i = 0; i < 40; i++) {
      particles.push({
        x: (Math.random() - 0.5) * size * 0.8,
        y: (Math.random() - 0.5) * size * 0.8,
        size: Math.random() * 2 + 1,
        speed: Math.random() * 0.02 + 0.01,
        opacity: Math.random() * 0.6 + 0.2,
      });
    }

    const render = () => {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;

      // 1. Ambient Glow Radial
      const radial = ctx.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.45);
      radial.addColorStop(0, colorConfig.glow);
      radial.addColorStop(0.7, "rgba(3, 7, 18, 0.2)");
      radial.addColorStop(1, "transparent");
      ctx.fillStyle = radial;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.45, 0, Math.PI * 2);
      ctx.fill();

      // 2. Rotating Outer Hex Ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.strokeStyle = colorConfig.primary;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const hx = Math.cos(a) * (size * 0.38);
        const hy = Math.sin(a) * (size * 0.38);
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // 3. Counter-rotating inner ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-angle * 1.5);
      ctx.strokeStyle = colorConfig.secondary;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 4. Floating Particles
      particles.forEach((p) => {
        p.y -= p.speed * 12;
        if (p.y < -size * 0.4) {
          p.y = size * 0.4;
          p.x = (Math.random() - 0.5) * size * 0.7;
        }
        ctx.fillStyle = colorConfig.primary;
        ctx.globalAlpha = p.opacity;
        ctx.beginPath();
        ctx.arc(cx + p.x, cy + p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      });

      // 5. Central 3D Faceted Shield Emblem
      ctx.save();
      ctx.translate(cx, cy);
      const shieldW = size * 0.28;
      const shieldH = size * 0.34;

      // Left Facet
      ctx.beginPath();
      ctx.moveTo(0, -shieldH * 0.65);
      ctx.lineTo(-shieldW, -shieldH * 0.35);
      ctx.lineTo(-shieldW * 0.8, shieldH * 0.15);
      ctx.lineTo(0, shieldH * 0.65);
      ctx.closePath();
      const leftGrad = ctx.createLinearGradient(-shieldW, -shieldH, 0, shieldH);
      leftGrad.addColorStop(0, colorConfig.primary);
      leftGrad.addColorStop(1, "rgba(10, 25, 47, 0.85)");
      ctx.fillStyle = leftGrad;
      ctx.fill();
      ctx.strokeStyle = colorConfig.primary;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Right Facet (with specular reflection)
      ctx.beginPath();
      ctx.moveTo(0, -shieldH * 0.65);
      ctx.lineTo(shieldW, -shieldH * 0.35);
      ctx.lineTo(shieldW * 0.8, shieldH * 0.15);
      ctx.lineTo(0, shieldH * 0.65);
      ctx.closePath();
      const rightGrad = ctx.createLinearGradient(0, -shieldH, shieldW, shieldH);
      rightGrad.addColorStop(0, "rgba(255, 255, 255, 0.4)");
      rightGrad.addColorStop(0.4, colorConfig.primary);
      rightGrad.addColorStop(1, "rgba(15, 23, 42, 0.95)");
      ctx.fillStyle = rightGrad;
      ctx.fill();
      ctx.stroke();

      // Center Crest Spine
      ctx.beginPath();
      ctx.moveTo(0, -shieldH * 0.65);
      ctx.lineTo(0, shieldH * 0.65);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Center Core Symbol
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, -shieldH * 0.05, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      angle += 0.015;
      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [status, size]);

  return (
    <div className="relative flex items-center justify-center pointer-events-none select-none">
      <canvas ref={canvasRef} width={size} height={size} className="drop-shadow-[0_0_25px_rgba(6,182,212,0.3)]" />
    </div>
  );
}
