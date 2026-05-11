"use client";

import * as React from "react";
import { motion } from "framer-motion";

import { ParticlesBackground } from "@/components/tars/particles/ParticlesBackground";
import { Sidebar, type SidebarSection } from "@/components/tars/sidebar/Sidebar";


export function NeonAppLayout({
  sidebarOpen,
  onToggle,
  activeSection,
  onSectionChange,
  children,
}: {
  sidebarOpen: boolean;
  onToggle: () => void;
  activeSection: SidebarSection;
  onSectionChange: (section: SidebarSection) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(1200px_circle_at_20%_0%,rgba(79,172,254,0.10),transparent_60%),radial-gradient(900px_circle_at_90%_20%,rgba(168,85,247,0.10),transparent_55%),linear-gradient(to_bottom,rgba(3,7,18,1),rgba(1,5,15,1))]">
      <ParticlesBackground />

      <div className="relative z-10 p-4 sm:p-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-stretch gap-6 h-full">
            <div className="hidden md:block flex-none">
              <Sidebar
                open={sidebarOpen}
                onToggle={onToggle}
                activeSection={activeSection}
                onSelect={onSectionChange}
              />
            </div>
            <div className="flex-1 min-w-0">{children}</div>
          </div>
        </div>
      </div>

      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[180px]"
        style={{
          background:
            "linear-gradient(to bottom, rgba(79,172,254,0.20), rgba(79,172,254,0) 65%)",
          filter: "blur(18px)",
        }}
        animate={{ opacity: [0.65, 1, 0.7] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
      />
    </div>
  );
}

