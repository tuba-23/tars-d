"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bot,
  Database,
  FolderKanban,
  Sparkles,
  Eye,
  Code2,
  Wrench,
  BarChart3,
  Settings,
  LayoutGrid,
  Home,
  Search,
  Moon,
  Sun,
  LogOut,
  Activity,
  FileText,
} from "lucide-react";

import { cn } from "@/lib/utils";

const items = [
  { label: "Assistant", icon: Home, section: "Assistant" },
  { label: "Memory", icon: Database, section: "Memory" },
  { label: "Projects", icon: FolderKanban, section: "Projects" },
  { label: "AI Tools", icon: Sparkles, section: "AI Tools" },
  { label: "OCR Vision", icon: Eye, section: "OCR Vision" },
  { label: "Code Studio", icon: Code2, section: "Code Studio" },
  { label: "Automation", icon: Wrench, section: "Automation" },
  { label: "Analytics", icon: BarChart3, section: "Analytics" },
  { label: "Settings", icon: Settings, section: "Settings" },
  { label: "Workspace", icon: LayoutGrid, section: "Workspace" },
] as const;

export type SidebarSection = (typeof items)[number]["section"];

type SidebarProps = {
  open: boolean;
  onToggle: () => void;
  activeSection: SidebarSection;
  onSelect: (section: SidebarSection) => void;
};

export function Sidebar({
  open,
  onToggle,
  activeSection,
  onSelect,
}: SidebarProps) {
  return (
    <div className="h-full">
      <motion.aside
        initial={false}
        animate={{ width: open ? 270 : 84 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "relative h-full overflow-hidden rounded-3xl border border-white/10 bg-white/5 backdrop-blur-xl",
          "shadow-[0_20px_70px_rgba(0,0,0,0.45)]"
        )}
      >
        <div className="flex items-center justify-between px-3 py-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-2xl border border-white/10 bg-gradient-to-br from-[#4facfe]/30 to-[#a855f7]/30 grid place-items-center">
              <span className="text-sm font-mono">T</span>
            </div>
            <AnimatePresence>
              {open && (
                <motion.div
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="leading-none"
                >
                  <div className="text-xs tracking-widest text-zinc-400">
                    T.A.R.S-D
                  </div>
                  <div className="text-sm font-semibold text-white">
                    Neural Console
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button
            type="button"
            aria-label="Toggle sidebar"
            onClick={onToggle}
            className="h-9 w-9 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 grid place-items-center text-zinc-200"
          >
            <span className="text-lg">{open ? "<" : ">"}</span>
          </button>
        </div>

        <nav className="mt-2 px-3 pb-3">
          <div className="space-y-1">
            {items.map((it) => {
              const Icon = it.icon;
              const isActive = activeSection === it.section;

              return (
                <button
                  key={it.section}
                  type="button"
                  onClick={() => onSelect(it.section)}
                  className={cn(
                    "group w-full flex items-center gap-3 px-3 py-2 rounded-2xl border transition-colors",
                    isActive
                      ? "bg-white/12 border-[#4facfe]/30 text-white"
                      : "border-transparent text-zinc-200 hover:bg-white/10 hover:border-white/10"
                  )}
                >
                  <span
                    className={cn(
                      "relative grid place-items-center h-9 w-9 rounded-2xl bg-white/5 border transition-colors",
                      isActive
                        ? "border-[#4facfe]/40"
                        : "border-white/10 group-hover:border-[#4facfe]/30"
                    )}
                  >
                    <Icon className="h-4.5 w-4.5" />
                    <span className="pointer-events-none absolute inset-0 rounded-2xl bg-[radial-gradient(circle_at_30%_20%,rgba(79,172,254,0.25),transparent_60%)] opacity-0 group-hover:opacity-100 transition-opacity" />
                  </span>
                  <AnimatePresence>
                    {open && (
                      <motion.span
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -8 }}
                        className="text-sm font-medium"
                      >
                        {it.label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              );
            })}
          </div>
        </nav>
      </motion.aside>
    </div>
  );
}
