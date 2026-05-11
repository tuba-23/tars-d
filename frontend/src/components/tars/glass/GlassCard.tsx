"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

type GlassCardProps = React.PropsWithChildren<{
  className?: string;
  glow?: "blue" | "violet" | "none";
}>;

export function GlassCard({ className, glow = "blue", children }: GlassCardProps) {
  const glowClass =
    glow === "violet"
      ? "[--glow-a:rgba(168,85,247,0.55)] [--glow-b:rgba(99,102,241,0.35)]"
      : glow === "blue"
        ? "[--glow-a:rgba(79,172,254,0.55)] [--glow-b:rgba(139,92,246,0.35)]"
        : "[--glow-a:transparent] [--glow-b:transparent]";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "relative overflow-hidden rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl",
        glowClass,
        "shadow-[0_0_0_1px_rgba(255,255,255,0.03),0_20px_60px_rgba(0,0,0,0.45)]",
        "after:absolute after:inset-0 after:bg-[radial-gradient(700px_circle_at_20%_0%,var(--glow-a),transparent_55%),radial-gradient(600px_circle_at_80%_0%,var(--glow-b),transparent_60%)] after:opacity-70 after:pointer-events-none",
        className
      )}
    >
      <div className="relative z-10">{children}</div>
    </motion.div>
  );
}

