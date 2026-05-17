"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { motion } from "framer-motion";

import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

import "react-syntax-highlighter/dist/esm/styles/prism/tomorrow";
import { 
  Gamepad2, Smile, Lightbulb, Frown, Moon, Wind, 
  Heart, Calendar, Target, Coffee, Trophy, Music, Tag
} from "lucide-react";

const STICKER_MAP: Record<string, React.FC<any>> = {
  bored: Gamepad2,
  happy: Smile,
  think: Lightbulb,
  sad: Frown,
  sleepy: Moon,
  calm: Wind,
  hug: Heart,
  plan: Calendar,
  focus: Target,
  relax: Coffee,
  game: Trophy,
  music: Music,
};

type Props = {
  role: "user" | "assistant";
  content: string;
};

export function MessageBubble({ role, content }: Props) {
  const isUser = role === "user";

  const rawContent = content || "";
  const stickerMatch = rawContent.match(/\[STICKER:(\w+)\]/);
  const stickerKey = stickerMatch ? stickerMatch[1] : null;
  const StickerIcon = stickerKey ? (STICKER_MAP[stickerKey] || Tag) : null;
  const cleanContent = rawContent.replace(/\[STICKER:\w+\]/g, "").trim();

  // DASHBOARD parsing
  if (cleanContent.startsWith("DASHBOARD:")) {
    const parts = cleanContent.replace("DASHBOARD:", "").split(":");
    return (
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className={cn(
          "group max-w-[86%] rounded-2xl px-4 py-3 border border-white/10 bg-white/5 backdrop-blur shadow-[0_12px_30px_rgba(0,0,0,0.25)] text-zinc-100",
        )}
      >
        <div className="font-semibold mb-3 text-[#4facfe]">Dashboard Summary</div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="bg-black/20 rounded-xl p-3 border border-white/5">
            <div className="text-zinc-400 text-xs mb-1">Total Tasks</div>
            <div className="text-lg font-mono text-white">{parts[0]}</div>
          </div>
          <div className="bg-black/20 rounded-xl p-3 border border-white/5">
            <div className="text-zinc-400 text-xs mb-1">Completed</div>
            <div className="text-lg font-mono text-white">{parts[1]}</div>
          </div>
          <div className="bg-black/20 rounded-xl p-3 border border-white/5">
            <div className="text-zinc-400 text-xs mb-1">Reminders</div>
            <div className="text-lg font-mono text-white">{parts[2]}</div>
          </div>
          <div className="bg-black/20 rounded-xl p-3 border border-white/5">
            <div className="text-zinc-400 text-xs mb-1">Focus Mode</div>
            <div className="text-lg font-mono text-white">{parts[3] === "True" ? "Active" : "Off"}</div>
          </div>
        </div>
      </motion.div>
    );
  }

  // TASKS_LIST parsing
  if (cleanContent.startsWith("TASKS_LIST:")) {
    const parts = cleanContent.replace("TASKS_LIST:", "").split("|").filter(Boolean);
    return (
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className={cn(
          "group max-w-[86%] rounded-2xl px-4 py-3 border border-white/10 bg-white/5 backdrop-blur shadow-[0_12px_30px_rgba(0,0,0,0.25)] text-zinc-100",
        )}
      >
        <div className="font-semibold mb-3 text-[#4facfe]">Your Tasks</div>
        <ul className="space-y-2">
          {parts.map(p => (
            <li key={p} className="text-sm bg-black/20 border border-white/5 rounded-xl px-3 py-2 flex items-center gap-2">
              <div className="h-1.5 w-1.5 rounded-full bg-[#a855f7]" />
              <span>{p.replace(/^\d+\.\s*/, "")}</span>
            </li>
          ))}
        </ul>
      </motion.div>
    );
  }


  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "group max-w-[86%] rounded-2xl px-4 py-3",
        "border border-white/10 bg-white/5 backdrop-blur",
        "shadow-[0_12px_30px_rgba(0,0,0,0.25)]",
        isUser
          ? "ml-auto bg-gradient-to-r from-[#4facfe] to-[#00f2fe] text-white border-white/15"
          : "bg-white/5 text-zinc-100 border-white/10"
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, [rehypeSanitize]]}
        components={{
          code(props) {
            const { className, children } = props as { className?: string; children?: React.ReactNode };
            const match = /language-(\w+)/.exec(className || "");
            const code = String(children ?? "").replace(/\n$/, "");

            // If this is a fenced code block with a language, highlight it.
            if (match) {
              return (
                <div className="not-prose -mx-4 px-4 py-2">
                  <SyntaxHighlighter
                    style={oneDark as unknown as Record<string, unknown>}
                    language={match[1]}
                    PreTag="div"
                    customStyle={{
                      margin: 0,
                      background: "transparent",
                      fontSize: 13,
                    }}
                  >
                    {code}
                  </SyntaxHighlighter>
                </div>
              );
            }

            // Inline code fallback
            return (
              <code
                className={cn(
                  "rounded-md bg-white/10 px-2 py-1 font-mono text-[0.95em]",
                  className
                )}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {cleanContent}
      </ReactMarkdown>
      {StickerIcon && (
        <div className="mt-3 flex justify-end">
          <div className="bg-white/10 rounded-full p-2 border border-white/20 shadow-lg" title={stickerKey || "Sticker"}>
            <StickerIcon className="h-5 w-5 text-white/90" />
          </div>
        </div>
      )}
    </motion.div>
  );
}
