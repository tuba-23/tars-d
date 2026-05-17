"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { motion } from "framer-motion";

type Particle = {
  id: number;
  x: number;
  y: number;
  size: number;
  delay: number;
  duration: number;
  opacity: number;
};

export const ParticlesBackground = React.memo(function ParticlesBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const particles = useMemo<Particle[]>(() => {
    const count = 42;
    const mulberry32 = (a: number) => {
      return () => {
        let t = (a += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

    const rand = mulberry32(123456789);


    return Array.from({ length: count }).map((_, i) => {
      const x = rand() * 100;
      const y = rand() * 100;
      const size = 1 + rand() * 2.2;
      const delay = rand() * 2;
      const duration = 6 + rand() * 8;
      const opacity = 0.25 + rand() * 0.5;

      return { id: i, x, y, size, delay, duration, opacity };
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

    const resize = () => {
      const { clientWidth, clientHeight } = canvas;
      canvas.width = Math.floor(clientWidth * dpr);
      canvas.height = Math.floor(clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const tick = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      ctx.clearRect(0, 0, w, h);

      // subtle neon drift
      ctx.globalCompositeOperation = "lighter";
      particles.forEach((p, idx) => {
        const t = (Date.now() / 1000 + p.delay) % p.duration;
        const k = t / p.duration;
        const driftX = (idx % 2 === 0 ? 1 : -1) * 6 * k;
        const driftY = -8 * k;
        const x = (p.x / 100) * w + driftX;
        const y = (p.y / 100) * h + driftY;

        const r = p.size;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 6);
        grad.addColorStop(0, `rgba(79, 172, 254, ${p.opacity})`);
        grad.addColorStop(0.55, `rgba(168, 85, 247, ${p.opacity * 0.55})`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalCompositeOperation = "source-over";

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("resize", resize);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, [particles]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
      <canvas ref={canvasRef} className="absolute inset-0" />
      <motion.div
        className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-[radial-gradient(circle_at_center,rgba(79,172,254,0.35),transparent_65%)] blur-2xl"
        animate={{ x: [0, 18, 0], y: [0, -10, 0] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute -bottom-28 -right-28 h-80 w-80 rounded-full bg-[radial-gradient(circle_at_center,rgba(168,85,247,0.28),transparent_60%)] blur-2xl"
        animate={{ x: [0, -14, 0], y: [0, 10, 0] }}
        transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
      />
    </div>
  );
});

