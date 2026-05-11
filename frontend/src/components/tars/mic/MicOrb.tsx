"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Mic } from "lucide-react";

export function MicOrb({
  listening,
  enabled,
  wakeStatus,
  onToggle,
}: {
  listening: boolean;
  enabled: boolean;
  wakeStatus: "OFF" | "ON" | "Listening";
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <motion.button
        type="button"
        aria-label="Microphone orb"
        onClick={onToggle}
        whileHover={{ y: -3, scale: 1.04 }}
        whileTap={{ scale: 0.98 }}
        className="relative h-18 w-18 rounded-full grid place-items-center border border-white/10 bg-white/5 backdrop-blur-xl text-white shadow-[0_20px_70px_rgba(0,0,0,0.5)]"
      >
        <motion.span
          aria-hidden
          className="absolute inset-0 rounded-full"
          style={{
            background:
              listening || wakeStatus === "Listening"
                ? "radial-gradient(circle at 30% 20%, rgba(255,8,68,0.55), transparent 55%), radial-gradient(circle at 80% 20%, rgba(168,85,247,0.35), transparent 60%)"
                : "radial-gradient(circle at 30% 20%, rgba(79,172,254,0.35), transparent 55%), radial-gradient(circle at 80% 20%, rgba(168,85,247,0.25), transparent 60%)",
          }}
        />

        <motion.span
          aria-hidden
          className="absolute -inset-4 rounded-full border border-white/10"
          animate={listening || wakeStatus === "Listening" ? { opacity: [0.1, 0.8, 0.1] } : { opacity: 0.1 }}
          transition={{ duration: 1.2, repeat: Infinity }}
          style={{ boxShadow: listening ? "0 0 35px rgba(255,8,68,0.35)" : "0 0 28px rgba(79,172,254,0.25)" }}
        />

        <Mic className="h-5.5 w-5.5" />
      </motion.button>

      <div className="text-[11px] text-zinc-400 tracking-widest uppercase">
        Wake: {enabled ? wakeStatus : "Disabled"}
      </div>
    </div>
  );
}

