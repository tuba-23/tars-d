"use client";

import { useEffect, useState, useRef } from "react";
import { Mic, Menu, ScanSearch, Sparkles, BarChart3, Bell, Activity, FileText, Code2, Settings, LogOut, Home, Search, Moon, Sun, Database, FolderKanban, Wrench, LayoutGrid, Eye, Clock, Cpu, MemoryStick } from "lucide-react";
import { motion } from "framer-motion";
import { GlassCard } from "@/components/tars/glass/GlassCard";
import { MessageBubble } from "@/components/tars/chats/MessageBubble";
import { MicOrb } from "@/components/tars/mic/MicOrb";
import { Sidebar } from "@/components/tars/sidebar/Sidebar";
import { ParticlesBackground } from "@/components/tars/particles/ParticlesBackground";

// Types
type WakeStatus = { enabled: boolean; listening: boolean; available: boolean };
type ScreenMode = "ocr" | "summarize" | "describe" | "analyze_actions";
type ChatMsg = { id: string; role: "user" | "assistant"; content: string };
type DashboardStats = {
  total_tasks: number;
  completed_tasks: number;
  reminders_set: number;
  focus_mode: boolean;
  daily_reminders: { task: string; time: string }[];
  mood_history: { mood: string; time: string }[];
  session_messages: number;
};
type CommandResponse = { reply?: string; response?: string; message?: string; mode?: string; error?: string };

const API = {
  command: "/api/command",
  wakeStatus: "/api/wake_status",
  wakeToggle: "/api/wake_toggle",
  notifications: "/api/notifications",
  dashboard: "/api/dashboard",
  screenAnalyze: "/api/screen/analyze",
};

const WAKE_PHRASES = ["hey tars", "okay tars", "ok tars", "hey tars d", "tars d", "tars"];

export default function Page() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeSection, setActiveSection] = useState("Assistant");
  const [wakeStatus, setWakeStatus] = useState({ enabled: false, listening: false, available: false });
  const [browserWakeEnabled, setBrowserWakeEnabled] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [statusLine, setStatusLine] = useState("Ready to assist.");
  const [chat, setChat] = useState<ChatMsg[]>([{ id: "welcome", role: "assistant", content: "T.A.R.S-D is ready. Say 'Hey Tars' to activate voice mode, or type a command." }]);
  const [draft, setDraft] = useState("");
  const [dashboard, setDashboard] = useState<DashboardStats | null>(null);
  const [notificationHistory, setNotificationHistory] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [screenBusy, setScreenBusy] = useState(false);
  const [browserListening, setBrowserListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [showScreenTools, setShowScreenTools] = useState(false);
  
  // Right sidebar state
  const [sessionUptime, setSessionUptime] = useState(0);
  const [cpuUsage, setCpuUsage] = useState(15);
  const [ramUsage, setRamUsage] = useState(25);
  const [activeModule, setActiveModule] = useState("Assistant");
  
  // Refs
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const awaitingWakeCommandRef = useRef(false);
  const manualCommandRef = useRef(false);
  const speakingRef = useRef(false);
  const startTimeRef = useRef(Date.now());

  // Initialize
  useEffect(() => {
    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognitionCtor) {
      setVoiceSupported(true);
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = "en-US";
      recognitionRef.current = recognition;
    }
    refreshWakeStatus();
    refreshDashboard();
    
    // Start uptime counter
    const uptimeInterval = setInterval(() => {
      setSessionUptime(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }, 1000);
    
    // Simulate CPU/RAM updates
    const resourceInterval = setInterval(() => {
      setCpuUsage(Math.floor(Math.random() * 30) + 10);
      setRamUsage(Math.floor(Math.random() * 20) + 20);
    }, 2000);
    
    return () => {
      clearInterval(uptimeInterval);
      clearInterval(resourceInterval);
    };
  }, []);

  // Audio/TTS - Enhanced with better error handling and queue management
  const speakText = (text: string) => {
    if (!("speechSynthesis" in window)) return;
    
    // Clean up the text for speech
    let spoken = text
      .replace(/\[STICKER:\w+\]/g, "")
      .replace(/`/g, "")
      .replace(/\*\*/g, "")
      .replace(/#{1,6}\s*/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\n+/g, ". ")
      .replace(/\s+/g, " ")
      .trim();
    
    if (!spoken) return;
    
    // Cancel any ongoing speech
    window.speechSynthesis.cancel();
    
    const utterance = new SpeechSynthesisUtterance(spoken);
    const voices = window.speechSynthesis.getVoices();
    
    // Try to find a good English voice
    const preferredVoice = voices.find((v) => /english|en-us/i.test(v.name)) ?? 
                          voices.find((v) => /en/i.test(v.lang)) ?? 
                          voices[0] ?? null;
    
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    
    utterance.onstart = () => { 
      speakingRef.current = true; 
      setStatusLine("Speaking..."); 
    };
    
    utterance.onend = () => { 
      speakingRef.current = false; 
      setStatusLine(browserListening ? "Listening..." : "Ready to assist."); 
    };
    
    utterance.onerror = (event) => {
      console.error("TTS Error:", event);
      speakingRef.current = false;
      setStatusLine("Ready to assist.");
    };
    
    window.speechSynthesis.speak(utterance);
  };

  // Screen capture
  const captureScreenFrameToDataUrl = async (): Promise<string> => {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
    try {
      const [track] = stream.getVideoTracks();
      const video = document.createElement("video");
      video.srcObject = new MediaStream([track]);
      await video.play();
      await new Promise((resolve) => setTimeout(resolve, 350));
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas capture is unavailable.");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    } finally {
      stream.getTracks().forEach((track) => track.stop());
    }
  };

  // Execute command
  const executeAssistantCommand = async (rawCommand: string, source: "text" | "voice" = "text") => {
    const command = rawCommand.trim();
    if (!command) return;
    setBusy(true);
    setStatusLine(source === "voice" ? "Processing..." : "Running command...");
    setChat((current) => [...current, { id: crypto.randomUUID(), role: "user", content: command }]);
    const assistantMessageId = crypto.randomUUID();
    setChat((current) => [...current, { id: assistantMessageId, role: "assistant", content: "Processing..." }]);

    const localScreenMode = inferScreenMode(command);
    if (localScreenMode) {
      await analyzeScreen(localScreenMode, assistantMessageId);
      setBusy(false);
      return;
    }

    try {
      const res = await fetch(API.command, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: command }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.reply || data.error || "Command failed");
      if (data.reply === "SCREEN_CAPTURE_REQUIRED") {
        const mode = typeof data.mode === "string" ? data.mode : "analyze_actions";
        await analyzeScreen(mode, assistantMessageId);
        return;
      }
      const rawReply = data.reply || data.response || data.message || data.error || "I couldn't process that response.";
      const replyText = rawReply.replace(/\[STICKER:\w+\]/g, "").trim();
      setChat((current) => current.map((m) => m.id === assistantMessageId ? { ...m, content: replyText } : m));
      setStatusLine("Ready to assist.");
      speakText(replyText);
      if (/notification/i.test(command)) setActiveSection("Memory");
      if (/dashboard|stats/i.test(command)) setActiveSection("Analytics");
      if (/open|launch|start/i.test(command)) setActiveSection("Automation");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown command error.";
      setChat((current) => current.map((m) => m.id === assistantMessageId ? { ...m, content: "Command failed: " + message } : m));
      setStatusLine("Command failed.");
    } finally {
      setBusy(false);
      await Promise.allSettled([refreshDashboard(), refreshWakeStatus()]);
    }
  };

  // Analyze screen
  const analyzeScreen = async (mode: ScreenMode, assistantMessageId: string) => {
    setScreenBusy(true);
    setActiveSection("OCR Vision");
    setStatusLine("Capturing screen...");
    setChat((current) => current.map((m) => m.id === assistantMessageId ? { ...m, content: "Capturing your screen..." } : m));

    try {
      const imageDataUrl = await captureScreenFrameToDataUrl();
      setStatusLine("Analyzing screen...");
      setChat((current) => current.map((m) => m.id === assistantMessageId ? { ...m, content: "Analyzing your screen..." } : m));

      const res = await fetch(API.screenAnalyze, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl, mode }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Screen analysis failed.");

      const result = (data.resultText || "No result returned.").replace(/\[STICKER:\w+\]/g, "");
      const ocrPreview = data.ocrText && data.ocrText !== result ? "\n\nOCR Preview:\n" + data.ocrText.slice(0, 1200) : "";
      setChat((current) => current.map((m) => m.id === assistantMessageId ? { ...m, content: result + ocrPreview } : m));
      setStatusLine("Ready to assist.");
      speakText(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Screen analysis failed.";
      setChat((current) => current.map((m) => m.id === assistantMessageId ? { ...m, content: "Screen analysis failed: " + message + "\n\nIf the browser blocked capture, try the OCR Vision quick buttons again from a direct click." } : m));
      setStatusLine("Screen capture needs attention.");
    } finally {
      setScreenBusy(false);
    }
  };

  // Refresh data
  const refreshWakeStatus = async () => {
    try {
      const res = await fetch(API.wakeStatus, { method: "GET", cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setWakeStatus((current) => ({ ...current, ...data }));
    } catch { /* ignore */ }
  };

  const refreshDashboard = async () => {
    try {
      const res = await fetch(API.dashboard, { method: "GET", cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setDashboard(data);
    } catch { /* ignore */ }
  };

  // Helper functions
  const inferScreenMode = (query: string): ScreenMode | null => {
    const q = query.toLowerCase().trim();
    if (["analyze my screen", "analyze the screen", "suggest next steps", "what should i do next", "what do i do next", "screen error", "screen warning", "look at the screen"].some((p) => q.includes(p))) return "analyze_actions";
    if (["summarize my screen", "summarize the screen", "summarize this page", "describe the page", "what is on my screen"].some((p) => q.includes(p))) return "summarize";
    if (["read my screen", "read the screen", "ocr", "scan this screen", "what does this say", "read what's on my screen"].some((p) => q.includes(p))) return "ocr";
    return null;
  };

  const extractWakeCommand = (transcript: string) => {
    const normalized = transcript.trim().toLowerCase();
    for (const phrase of WAKE_PHRASES) {
      if (normalized === phrase) return "";
      if (normalized.startsWith(phrase + " ") || normalized.startsWith(phrase + ",")) {
        const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const pattern = new RegExp("^" + escaped + "[\\s,:-]*", "i");
        return transcript.replace(pattern, "").trim();
      }
    }
    return null;
  };

  const handleVoiceTranscript = async (transcript: string) => {
    const wakeCommand = extractWakeCommand(transcript);
    if (manualCommandRef.current) { manualCommandRef.current = false; await executeAssistantCommand(transcript, "voice"); return; }
    if (awaitingWakeCommandRef.current) { awaitingWakeCommandRef.current = false; await executeAssistantCommand(transcript, "voice"); return; }
    if (browserWakeEnabled && wakeCommand !== null) {
      if (wakeCommand) { await executeAssistantCommand(wakeCommand, "voice"); }
      else { awaitingWakeCommandRef.current = true; setStatusLine("Listening for your command..."); }
    }
  };

  // Voice control
  const startRecognition = () => {
    if (!recognitionRef.current) { setVoiceError("Speech recognition is not supported in this browser."); return; }
    try { window.speechSynthesis.cancel(); recognitionRef.current.start(); } catch { /* ignore */ }
  };

  const stopRecognition = () => {
    awaitingWakeCommandRef.current = false;
    manualCommandRef.current = false;
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
  };

  const startManualVoiceCommand = () => {
    setActiveSection("Automation");
    if (!voiceSupported) { setVoiceError("Speech recognition is not supported in this browser."); return; }
    manualCommandRef.current = true;
    awaitingWakeCommandRef.current = false;
    setStatusLine("Listening for a voice command...");
    startRecognition();
  };

  const toggleWakeAssistant = async () => {
    const nextEnabled = !(browserWakeEnabled || wakeStatus.enabled);
    setVoiceError(null);
    if (voiceSupported) {
      setBrowserWakeEnabled(nextEnabled);
      if (nextEnabled) { setStatusLine("Listening for 'Hey Tars'..."); startRecognition(); }
      else { stopRecognition(); setStatusLine("Wake mode disabled."); }
    } else if (!wakeStatus.available) { setVoiceError("Wake mode needs either browser speech recognition or a configured backend wakeword model."); }
    if (wakeStatus.available) {
      try {
        const res = await fetch(API.wakeToggle, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: nextEnabled }) });
        if (res.ok) { const data = await res.json(); setWakeStatus((current) => ({ ...current, ...data })); }
      } catch { setVoiceError("Backend wakeword toggle failed."); }
    }
  };

  // Effects
  useEffect(() => {
    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;
    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onstart = () => {
      setBrowserListening(true);
      setVoiceError(null);
      setStatusLine(awaitingWakeCommandRef.current || manualCommandRef.current ? "Listening for command..." : "Listening for 'Hey Tars'...");
    };

    recognition.onresult = (event) => {
      const lastResult = event.results[event.results.length - 1];
      const transcript = lastResult?.[0]?.transcript?.trim();
      if (!transcript) return;
      handleVoiceTranscript(transcript);
    };

    recognition.onerror = (event) => {
      setBrowserListening(false);
      setVoiceError(event.error || "voice-error");
      if (event.error === "not-allowed") {
        setBrowserWakeEnabled(false);
        setStatusLine("Microphone permission was denied.");
      } else { setStatusLine("Voice error: " + event.error); }
    };

    recognition.onend = () => {
      setBrowserListening(false);
      if (browserWakeEnabled && !speakingRef.current) {
        window.setTimeout(() => { startRecognition(); }, 450);
      } else if (!speakingRef.current) { setStatusLine("Ready to assist."); }
    };

    recognitionRef.current = recognition;
    return () => {
      try { recognition.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    };
  }, [browserWakeEnabled]);

  useEffect(() => {
    const pollNotifications = async () => {
      try {
        const res = await fetch(API.notifications, { method: "GET", cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const incoming = Array.isArray(data.notifications) ? data.notifications : [];
        if (incoming.length === 0) return;
        setNotificationHistory((current) => current.slice(-12).concat(incoming));
        incoming.forEach((item) => { setChat((current) => [...current, { id: crypto.randomUUID(), role: "assistant", content: item }]); speakText(item); });
      } catch { /* ignore */ }
    };
    const initialPoll = window.setTimeout(() => { void pollNotifications(); }, 0);
    const notificationsInterval = window.setInterval(() => { void pollNotifications(); }, 3000);
    return () => { window.clearTimeout(initialPoll); window.clearInterval(notificationsInterval); };
  }, []);

  useEffect(() => {
    const wakeInterval = window.setInterval(() => { void refreshWakeStatus(); }, 2500);
    const dashboardInterval = window.setInterval(() => { void refreshDashboard(); }, 6000);
    return () => { window.clearInterval(wakeInterval); window.clearInterval(dashboardInterval); };
  }, []);

  // UI state
  const voiceEnabled = browserWakeEnabled || wakeStatus.enabled;
  const voiceListening = browserListening || wakeStatus.listening;
  const voiceAvailable = voiceSupported || wakeStatus.available;

  const wakeOrbStatus = !voiceAvailable ? "OFF" : voiceListening ? "Listening" : voiceEnabled ? "ON" : "OFF";

  // Format uptime
  const formatUptime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Render
  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(1200px_circle_at_20%_0%,rgba(79,172,254,0.10),transparent_60%),radial-gradient(900px_circle_at_90%_20%,rgba(168,85,247,0.10),transparent_55%),linear-gradient(to_bottom,rgba(3,7,18,1),rgba(1,5,15,1))]">
      <ParticlesBackground />
      <div className="relative z-10 p-4 sm:p-6">
        <div className="mx-auto max-w-7xl">
          <div className="flex items-stretch gap-6 h-full">
            {/* Left Sidebar */}
            <div className="hidden md:block flex-none">
              <Sidebar open={sidebarOpen} onToggle={() => setSidebarOpen((value) => !value)} activeSection={activeSection} onSelect={setActiveSection} />
            </div>
            
            {/* Main Content */}
            <div className="flex-1 min-w-0">
              <GlassCard className="p-4 sm:p-5 h-[calc(100vh-2rem)]" glow="blue">
                {/* Header */}
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div className="flex items-center gap-3">
                    <button type="button" className="md:hidden h-10 w-10 rounded-xl border border-white/10 bg-white/5 grid place-items-center" onClick={() => setSidebarOpen((value) => !value)} aria-label="Toggle sidebar">
                      <Menu className="h-5 w-5" />
                    </button>
                    <div>
                      <div className="text-xs tracking-widest text-zinc-400">T.A.R.S-D</div>
                      <div className="text-sm font-semibold text-white">Neural Console</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="hidden sm:flex items-center gap-2 text-xs text-zinc-400">
                      <div className={"h-2 w-2 rounded-full " + (voiceListening ? "bg-red-500 animate-pulse" : voiceEnabled ? "bg-green-500" : "bg-zinc-600")} />
                      <span>Wake: {voiceEnabled ? (voiceListening ? "Listening" : "ON") : "OFF"}</span>
                    </div>
                    <MicOrb listening={voiceListening} enabled={voiceEnabled} wakeStatus={wakeOrbStatus} onToggle={toggleWakeAssistant} />
                  </div>
                </div>

                {/* Status Line */}
                <div className="mb-4 text-xs text-zinc-400 font-mono">{statusLine}</div>

                {/* Main Content Area */}
                <div className="flex-1 overflow-hidden flex flex-col gap-4">
                  {/* Chat Area */}
                  <div className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
                    {chat.map((msg) => (
                      <MessageBubble key={msg.id} role={msg.role} content={msg.content} />
                    ))}
                  </div>

                  {/* Quick Actions - Show Tasks and Notifications only */}
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => void executeAssistantCommand("show tasks")} className="rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs text-left transition-colors">
                      <div className="font-medium">Show Tasks</div>
                    </button>
                    <button type="button" onClick={() => void executeAssistantCommand("summarize the latest notifications")} className="rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs text-left transition-colors">
                      <div className="font-medium">Notifications</div>
                    </button>
                  </div>

                  {/* Text Input */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && draft.trim()) { void executeAssistantCommand(draft); setDraft(""); } }}
                      placeholder="Type a command..."
                      className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#4facfe]/30"
                    />
                    <button type="button" onClick={startManualVoiceCommand} className="h-12 w-12 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 grid place-items-center">
                      <Mic className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </GlassCard>
            </div>

            {/* Right Sidebar - Live Data */}
            <div className="hidden lg:block flex-none w-64">
              <GlassCard className="p-4 h-[calc(100vh-2rem)]" glow="violet">
                <div className="text-sm font-semibold text-white mb-4">Live System Status</div>
                
                {/* Session Uptime */}
                <div className="mb-4">
                  <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
                    <Clock className="h-3 w-3" />
                    <span>Session Uptime</span>
                  </div>
                  <div className="text-2xl font-mono text-white">{formatUptime(sessionUptime)}</div>
                </div>

                {/* Wake Word Status */}
                <div className="mb-4">
                  <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
                    <Mic className="h-3 w-3" />
                    <span>Wake Word</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className={"h-2 w-2 rounded-full " + (voiceEnabled ? "bg-green-500" : "bg-zinc-600")} />
                    <span className="text-sm text-white">{voiceEnabled ? "Active" : "Inactive"}</span>
                  </div>
                  <div className="text-xs text-zinc-500 mt-1">
                    {voiceListening ? "Listening..." : "Waiting for 'Hey Tars'"}
                  </div>
                </div>

                {/* Active Module */}
                <div className="mb-4">
                  <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
                    <Activity className="h-3 w-3" />
                    <span>Active Module</span>
                  </div>
                  <div className="text-sm text-white">{activeModule}</div>
                </div>

                {/* CPU Usage */}
                <div className="mb-4">
                  <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
                    <div className="flex items-center gap-1">
                      <Cpu className="h-3 w-3" />
                      <span>CPU</span>
                    </div>
                    <span>{cpuUsage}%</span>
                  </div>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <motion.div 
                      className="h-full bg-[#4facfe]"
                      initial={{ width: 0 }}
                      animate={{ width: `${cpuUsage}%` }}
                      transition={{ duration: 0.5 }}
                    />
                  </div>
                </div>

                {/* RAM Usage */}
                <div className="mb-4">
                  <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
                    <div className="flex items-center gap-1">
                      <MemoryStick className="h-3 w-3" />
                      <span>RAM</span>
                    </div>
                    <span>{ramUsage}%</span>
                  </div>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <motion.div 
                      className="h-full bg-[#a855f7]"
                      initial={{ width: 0 }}
                      animate={{ width: `${ramUsage}%` }}
                      transition={{ duration: 0.5 }}
                    />
                  </div>
                </div>

                {/* Quick Stats */}
                <div className="mt-6 pt-4 border-t border-white/10">
                  <div className="text-xs font-semibold text-zinc-400 mb-2">Quick Stats</div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Tasks</span>
                      <span className="text-white">{dashboard?.total_tasks ?? 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Notifications</span>
                      <span className="text-white">{notificationHistory.length}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Messages</span>
                      <span className="text-white">{dashboard?.session_messages ?? 0}</span>
                    </div>
                  </div>
                </div>
              </GlassCard>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
