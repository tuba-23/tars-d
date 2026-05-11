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

type Props = {
  role: "user" | "assistant";
  content: string;
};

export function MessageBubble({ role, content }: Props) {
  const isUser = role === "user";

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
        {content}
      </ReactMarkdown>
    </motion.div>
  );
}
