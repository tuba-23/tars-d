"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Code2, Eye, Sparkles, Database } from "lucide-react";

import { GlassCard } from "@/components/tars/glass/GlassCard";

type Feature = {
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  glow: "blue" | "violet" | "none";
};

const FEATURES: Feature[] = [
  {
    title: "Smart OCR",
    description: "Detect text instantly and turn screenshots into actionable guidance.",
    icon: Eye,
    glow: "blue",
  },
  {
    title: "Code Assistant",
    description: "Explain code, suggest fixes, and generate snippets tailored to your task.",
    icon: Code2,
    glow: "violet",
  },
  {
    title: "AI Writing",
    description: "Draft emails, summaries, and creative content with cyber-clean formatting.",
    icon: Sparkles,
    glow: "blue",
  },
  {
    title: "Data Analysis",
    description: "Summarize insights and highlight patterns from your documents.",
    icon: Database,
    glow: "violet",
  },
];

export function FeatureCardsSection() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {FEATURES.map((f, idx) => {
        const Icon = f.icon;
        return (
          <motion.div
            key={f.title}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: idx * 0.03 }}
            whileHover={{ scale: 1.02 }}
          >
            <GlassCard className="h-full" glow={f.glow}>
              <div className="p-4 h-full">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">{f.title}</div>
                    <div className="mt-1 text-zinc-300 text-sm leading-relaxed">
                      {f.description}
                    </div>
                  </div>
                  <div className="shrink-0 rounded-2xl border border-white/10 bg-white/5 p-3">
                    <Icon className="h-5 w-5 text-cyber-blue" />
                  </div>
                </div>
              </div>
            </GlassCard>
          </motion.div>
        );
      })}
    </div>
  );
}

