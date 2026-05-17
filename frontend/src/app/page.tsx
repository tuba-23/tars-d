"use client";

import {
  useEffect, useState, useRef, useCallback, useMemo, memo,
} from "react";
import {
  Mic, MicOff, Menu, ScanSearch, Sparkles, BarChart3, Bell, Activity,
  FileText, Code2, Home, Search, Database, FolderKanban,
  Wrench, Eye, Clock, Cpu, MemoryStick, CheckCircle2, Plus, Play,
  RefreshCw, Terminal, Zap, Volume2, VolumeX, Camera,
  Video, VideoOff, Clipboard, StickyNote, Wifi, WifiOff, X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { GlassCard }    from "@/components/tars/glass/GlassCard";
import { MessageBubble } from "@/components/tars/chats/MessageBubble";
import { MicOrb }       from "@/components/tars/mic/MicOrb";
import { Sidebar, SidebarSection } from "@/components/tars/sidebar/Sidebar";

// ─── Types ────────────────────────────────────────────────────────────────────
type WakeStatus = { enabled: boolean; listening: boolean; available: boolean };
type ScreenMode = "ocr" | "summarize" | "describe" | "analyze_actions";
type ChatMsg    = { id: string; role: "user" | "assistant"; content: string; ts?: string };
type VoiceState = "idle" | "wake_listening" | "command_listening" | "processing" | "speaking";
type DashboardStats = {
  total_tasks: number; completed_tasks: number; reminders_set: number;
  focus_mode: boolean; daily_reminders: { task: string; time: string }[];
  mood_history: { mood: string; time: string }[];
  session_messages: number; cpu_usage?: number; ram_usage?: number;
  recording_active?: boolean; notes_count?: number;
};

// ─── Constants ────────────────────────────────────────────────────────────────
const API = {
  command:       "/api/command",
  wakeStatus:    "/api/wake_status",
  wakeToggle:    "/api/wake_toggle",
  notifications: "/api/notifications",
  dashboard:     "/api/dashboard",
  screenAnalyze: "/api/screen/analyze",
  tasks:         "/api/tasks",
  notes:         "/api/notes",
  clearMemory:   "/api/clear_memory",
  cameraCapture: "/api/camera/capture",
  recStart:      "/api/recording/start",
  recStop:       "/api/recording/stop",
};

const WAKE_PHRASES = [
  "hey tars","okay tars","ok tars","hey tars d","tars d","tars",
  "hey t.a.r.s","t.a.r.s",
];

const QUICK_CMDS = [
  "show tasks","plan my day","focus mode","take a break",
  "system info","what time is it","give me a tip","open calculator",
];

const AI_TOOLS = [
  { title:"Smart Assistant",  desc:"Chat, questions, and AI conversations.",     icon:Sparkles,     cmd:"how are you doing today" },
  { title:"Task Planner",     desc:"Tasks, reminders, and daily plans.",          icon:CheckCircle2, cmd:"show tasks" },
  { title:"Read Screen",      desc:"Extract all visible text using OCR.",         icon:ScanSearch,   cmd:"__OCR__" },
  { title:"Analyze Screen",   desc:"Understand screen and suggest next steps.",   icon:Eye,          cmd:"__ANALYZE__" },
  { title:"Summarize Screen", desc:"Summarize the current page on screen.",       icon:FileText,     cmd:"__SUMMARIZE__" },
  { title:"Web Search",       desc:"Search anything on the web instantly.",       icon:Search,       cmd:"search the web for latest AI tools" },
  { title:"Code Helper",      desc:"Write, debug, and explain code.",             icon:Code2,        cmd:"write a python function to sort a list" },
  { title:"System Info",      desc:"CPU, RAM, battery, IP address stats.",        icon:Cpu,          cmd:"system info" },
  { title:"Fun & Games",      desc:"Riddles, trivia, facts, and games.",          icon:Sparkles,     cmd:"give me a fun fact" },
];

const AUTOMATION_CMDS = [
  "open notepad","open calculator","open file explorer",
  "open downloads","open documents","take a screenshot",
  "search the web for AI project ideas",
  "set reminder to drink water in 10 minutes",
  "volume up","volume down","lock screen",
];

const PROJECTS = [
  { title:"Voice Assistant Core",  status:"Active",      desc:"Wake word, continuous STT, voice commands, TTS pipeline." },
  { title:"OCR Vision Engine",     status:"Ready",       desc:"Screen capture, EasyOCR + GPT-4o vision analysis." },
  { title:"Desktop Automation",    status:"Active",      desc:"App launch, file management, system control, web search." },
  { title:"Camera & Recording",    status:"Ready",       desc:"Photo capture via OpenCV, screen video recording with mss." },
  { title:"Agentic AI Core",       status:"In Progress", desc:"Multi-step task execution, context memory, mood detection." },
  { title:"Future Plugins",        status:"Planned",     desc:"Smart home, email, calendar, browser control integration." },
];

// ─── Utils ────────────────────────────────────────────────────────────────────
let _idN = 0;
function makeId(): string {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID) {
    try { return globalThis.crypto.randomUUID(); } catch {}
  }
  return `id-${Date.now()}-${++_idN}`;
}
const nowStr = () =>
  new Date().toLocaleTimeString("en-US", { hour:"2-digit", minute:"2-digit" });

// ─── Sub-components ────────────────────────────────────────────────────────────
const Panel = memo(({ title, children, className="", action }: {
  title:string; children:React.ReactNode; className?:string; action?:React.ReactNode;
}) => (
  <div className={`rounded-3xl border border-white/10 bg-white/5 p-5 ${className}`}>
    <div className="mb-4 flex items-center justify-between">
      <h3 className="text-base font-semibold text-white">{title}</h3>
      {action}
    </div>
    {children}
  </div>
));
Panel.displayName = "Panel";

const InfoCard = memo(({ icon:Icon, title, value, text, accent="blue" }: {
  icon:any; title:string; value:string|number; text:string; accent?:"blue"|"violet"|"green"|"red";
}) => {
  const cls = { blue:"text-[#4facfe]", violet:"text-[#a855f7]", green:"text-green-400", red:"text-red-400" }[accent];
  return (
    <div className="rounded-3xl border border-white/10 bg-white/5 p-5 transition hover:bg-white/10">
      <div className="flex items-center justify-between gap-4">
        <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
          <Icon className={`h-5 w-5 ${cls}`} />
        </div>
        <div className={`text-right text-xl font-semibold ${cls}`}>{value}</div>
      </div>
      <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-zinc-400">{text}</p>
    </div>
  );
});
InfoCard.displayName = "InfoCard";

const EmptyState = memo(({ text, icon:Icon }: { text:string; icon?:any }) => (
  <div className="rounded-2xl border border-dashed border-white/10 bg-black/20 px-4 py-6 text-center text-sm text-zinc-500">
    {Icon && <Icon className="mx-auto mb-2 h-6 w-6 opacity-40" />}
    {text}
  </div>
));
EmptyState.displayName = "EmptyState";

const MiniStat = memo(({ label, value }: { label:string; value:number|string }) => (
  <div className="mb-2 flex justify-between text-xs">
    <span className="text-zinc-500">{label}</span>
    <span className="text-white">{value}</span>
  </div>
));
MiniStat.displayName = "MiniStat";

const Meter = memo(({ icon:Icon, label, value, violet }: {
  icon:any; label:string; value:number; violet?:boolean;
}) => (
  <div className="mb-4">
    <div className="mb-1 flex items-center justify-between text-xs text-zinc-400">
      <div className="flex items-center gap-1"><Icon className="h-3.5 w-3.5" /><span>{label}</span></div>
      <span className={value>80?"text-red-400":""}>{value}%</span>
    </div>
    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
      <motion.div
        className={`h-full ${value>80?"bg-red-500":violet?"bg-[#a855f7]":"bg-[#4facfe]"}`}
        initial={{ width:0 }}
        animate={{ width:`${value}%` }}
        transition={{ duration:0.5 }}
      />
    </div>
  </div>
));
Meter.displayName = "Meter";

// Voice state label
const VOICE_LABELS: Record<VoiceState,string> = {
  idle:              "Ready to assist.",
  wake_listening:    "👂 Listening for 'Hey Tars'…",
  command_listening: "🎙️ Speak your command…",
  processing:        "⚙️ Processing…",
  speaking:          "🔊 Speaking…",
};

// ─── Main Page ─────────────────────────────────────────────────────────────────
export default function Page() {
  // ── Layout state ────────────────────────────────────────────────────────────
  const [sidebarOpen,   setSidebarOpen]   = useState(true);
  const [activeSection, setActiveSection] = useState<SidebarSection>("Assistant");

  // ── Voice / wake state ───────────────────────────────────────────────────────
  const [wakeStatus,    setWakeStatus]    = useState<WakeStatus>({ enabled:false, listening:false, available:false });
  const [browserWake,   setBrowserWake]   = useState(false);
  const [voiceSupported,setVoiceSupported]= useState(false);
  const [voiceState,    setVoiceState]    = useState<VoiceState>("idle");
  const [micError,      setMicError]      = useState<string|null>(null);
  const [permGranted,   setPermGranted]   = useState(false);
  const [ttsEnabled,    setTtsEnabled]    = useState(true);

  // ── Chat state ───────────────────────────────────────────────────────────────
  const [chat, setChat] = useState<ChatMsg[]>([{
    id:"welcome", role:"assistant", ts:nowStr(),
    content:"👋 **T.A.R.S-D online.** I'm your hands-free AI assistant — voice, screen, files, and more.\n\nSay **'Hey Tars'** to activate, or type a command below. Say **'help'** to see all capabilities.",
  }]);
  const [draft, setDraft] = useState("");
  const [busy,  setBusy]  = useState(false);

  // ── Screen / camera state ────────────────────────────────────────────────────
  const [screenBusy,   setScreenBusy]   = useState(false);
  const [recording,    setRecording]    = useState(false);
  const [cameraActive, setCameraActive] = useState(false);

  // ── Dashboard / data state ───────────────────────────────────────────────────
  const [dashboard,    setDashboard]    = useState<DashboardStats|null>(null);
  const [notifHistory, setNotifHistory] = useState<string[]>([]);
  const [taskList,     setTaskList]     = useState<string[]>([]);
  const [notesList,    setNotesList]    = useState<string[]>([]);
  const [newTask,      setNewTask]      = useState("");
  const [newNote,      setNewNote]      = useState("");

  // ── System state ─────────────────────────────────────────────────────────────
  const [sessionUptime, setSessionUptime] = useState(0);
  const [cpuUsage,      setCpuUsage]      = useState(0);
  const [ramUsage,      setRamUsage]      = useState(0);
  const [backendOnline, setBackendOnline] = useState<boolean|null>(null);

  // ── Refs ────────────────────────────────────────────────────────────────────
  const recogRef       = useRef<any>(null);
  const awaitCmdRef    = useRef(false);
  const manualRef      = useRef(false);
  const speakingRef    = useRef(false);
  const browserWakeRef = useRef(false);
  const ttsRef         = useRef(true);
  const startTimeRef   = useRef(Date.now());
  const chatEndRef     = useRef<HTMLDivElement|null>(null);
  const prevWakeKey    = useRef("");
  const prevDashKey    = useRef("");

  // Keep refs in sync with state
  useEffect(() => { browserWakeRef.current = browserWake; }, [browserWake]);
  useEffect(() => { ttsRef.current = ttsEnabled; }, [ttsEnabled]);

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const fmtUptime = (s:number) =>
    `${String(Math.floor(s/3600)).padStart(2,"0")}:${String(Math.floor((s%3600)/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;

  // ── Boot ─────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const SRC = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SRC) setVoiceSupported(true);

    // Check mic permission
    navigator.permissions?.query({ name:"microphone" as PermissionName })
      .then(p => { if (p.state==="granted") setPermGranted(true); })
      .catch(() => {});

    // Pre-load voices for TTS
    window.speechSynthesis?.getVoices();
    window.speechSynthesis?.addEventListener?.("voiceschanged", () => {});

    void checkBackend();
    void refreshWakeStatus();
    void refreshDashboard();
    void fetchTasks();
    void fetchNotes();

    const intervals = [
      setInterval(() => setSessionUptime(Math.floor((Date.now()-startTimeRef.current)/1000)), 1000),
      setInterval(() => void checkBackend(), 20000),
      setInterval(() => void refreshWakeStatus(), 4000),
      setInterval(() => void refreshDashboard(), 8000),
    ];
    return () => intervals.forEach(clearInterval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior:"smooth" }); }, [chat]);

  // ── Backend health ───────────────────────────────────────────────────────────
  const checkBackend = useCallback(async () => {
    try {
      const res = await fetch(API.dashboard, { cache:"no-store", signal:AbortSignal.timeout(3000) });
      setBackendOnline(res.ok);
    } catch { setBackendOnline(false); }
  }, []);

  // ── Data fetchers ────────────────────────────────────────────────────────────
  const fetchTasks = useCallback(async () => {
    try {
      const res = await fetch(API.tasks, { cache:"no-store" });
      if (res.ok) { const d = await res.json(); setTaskList(d.tasks || []); }
    } catch {}
  }, []);

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch(API.notes, { cache:"no-store" });
      if (res.ok) { const d = await res.json(); setNotesList(d.notes || []); }
    } catch {}
  }, []);

  const refreshWakeStatus = useCallback(async () => {
    try {
      const res  = await fetch(API.wakeStatus, { cache:"no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const key  = JSON.stringify(data);
      if (key !== prevWakeKey.current) { prevWakeKey.current=key; setWakeStatus(data); }
    } catch {}
  }, []);

  const refreshDashboard = useCallback(async () => {
    try {
      const res  = await fetch(API.dashboard, { cache:"no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const key  = JSON.stringify(data);
      if (key !== prevDashKey.current) {
        prevDashKey.current = key;
        setDashboard(data);
        if (data.cpu_usage !== undefined) setCpuUsage(Math.round(data.cpu_usage));
        if (data.ram_usage !== undefined) setRamUsage(Math.round(data.ram_usage));
      }
    } catch {}
  }, []);

  // ── Notification polling ─────────────────────────────────────────────────────
  useEffect(() => {
    const poll = async () => {
      try {
        const res  = await fetch(API.notifications, { cache:"no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const incoming: string[] = Array.isArray(data.notifications) ? data.notifications : [];
        if (!incoming.length) return;
        setNotifHistory(p => [...p.slice(-60), ...incoming]);
        incoming.forEach(n => {
          setChat(c => [...c, { id:makeId(), role:"assistant", ts:nowStr(), content:`🔔 ${n}` }]);
          speakRef.current(n);
        });
      } catch {}
    };
    const t = setTimeout(() => void poll(), 1500);
    const i = setInterval(() => void poll(), 5000);
    return () => { clearTimeout(t); clearInterval(i); };
  }, []); // eslint-disable-line

  // ── TTS ──────────────────────────────────────────────────────────────────────
  const speakText = useCallback((text:string) => {
    if (!ttsRef.current || !("speechSynthesis" in window)) return;
    const clean = text
      .replace(/\[STICKER:\w+\]/g,"")
      .replace(/[*_#`]/g,"")
      .replace(/\n+/g,". ")
      .replace(/\s+/g," ")
      .trim()
      .slice(0, 350);
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(clean);
    const voices = window.speechSynthesis.getVoices();
    utt.voice = voices.find(v=>/en-us/i.test(v.name)) ??
                voices.find(v=>/en/i.test(v.lang)) ?? voices[0] ?? null;
    utt.rate=1.05; utt.pitch=1; utt.volume=1;
    utt.onstart = () => { speakingRef.current=true; setVoiceState("speaking"); };
    utt.onend   = () => {
      speakingRef.current=false;
      setVoiceState(browserWakeRef.current ? "wake_listening" : "idle");
    };
    utt.onerror = () => { speakingRef.current=false; setVoiceState("idle"); };
    // Workaround: Chrome sometimes cuts off long utterances — split if needed
    try { window.speechSynthesis.speak(utt); } catch {}
  }, []);

  const speakRef = useRef(speakText);
  useEffect(() => { speakRef.current = speakText; }, [speakText]);

  // ── Screen capture (must be direct user gesture) ─────────────────────────────
  const captureScreen = useCallback(async (): Promise<string> => {
    if (!navigator.mediaDevices?.getDisplayMedia)
      throw new Error("Screen capture requires Chrome/Edge on HTTPS or localhost.");
    const stream = await navigator.mediaDevices.getDisplayMedia({ video:true, audio:false });
    try {
      const track = stream.getVideoTracks()[0];
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = new MediaStream([track]);
      await new Promise<void>((res,rej) => {
        video.onloadedmetadata = () => video.play().then(res).catch(rej);
        video.onerror = rej;
      });
      await new Promise(r => setTimeout(r, 400));
      const canvas = document.createElement("canvas");
      canvas.width  = video.videoWidth  || 1920;
      canvas.height = video.videoHeight || 1080;
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.85);
    } finally {
      stream.getTracks().forEach(t => t.stop());
    }
  }, []);

  const analyzeScreen = useCallback(async (mode: ScreenMode) => {
    if (screenBusy) return;
    const msgId = makeId();
    setScreenBusy(true);
    setChat(c => [...c, { id:msgId, role:"assistant", ts:nowStr(), content:"Requesting screen share…" }]);
    try {
      const imageDataUrl = await captureScreen();
      setChat(c => c.map(m => m.id===msgId ? { ...m, content:"🔍 Analyzing screen…" } : m));
      const res  = await fetch(API.screenAnalyze, {
        method:"POST", headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({ imageDataUrl, mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed.");
      const result = (data.resultText || "No result.").replace(/\[STICKER:\w+\]/g,"").trim();
      const extra  = (mode==="ocr" && data.ocrText && data.ocrText!==result)
        ? `\n\n**Extracted Text:**\n${data.ocrText.slice(0,2000)}` : "";
      setChat(c => c.map(m => m.id===msgId ? { ...m, content:result+extra } : m));
      speakRef.current(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Screen capture failed.";
      setChat(c => c.map(m => m.id===msgId ? { ...m, content:
        /permission|not allowed|denied/i.test(msg)
          ? "Screen sharing was denied. Click the button again and choose 'Allow Share' in the browser dialog."
          : `Screen error: ${msg}`
      } : m));
    } finally { setScreenBusy(false); }
  }, [screenBusy, captureScreen]);

  // ── Command executor ──────────────────────────────────────────────────────────
  const execCommand = useCallback(async (raw:string, source:"text"|"voice"="text") => {
    const query = raw.trim();
    if (!query) return;
    setBusy(true);
    if (source==="voice") setVoiceState("processing");

    const uid = makeId(), aid = makeId();
    setChat(c => [
      ...c,
      { id:uid, role:"user",      ts:nowStr(), content:query },
      { id:aid, role:"assistant", ts:nowStr(), content:"…" },
    ]);

    try {
      const res  = await fetch(API.command, {
        method:"POST", headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({ query }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.reply || data.error || "Command failed.");

      // Screen capture required by backend
      if (data.reply === "SCREEN_CAPTURE_REQUIRED") {
        const ml: Record<string,string> = {
          ocr:"Read Screen", summarize:"Summarize Screen", analyze_actions:"Analyze Screen",
        };
        setChat(c => c.map(m => m.id===aid ? { ...m, content:
          `To analyze your screen, click **"${ml[data.mode] || "Screen"}"** in the OCR Vision section. The browser requires a direct click to permit screen sharing.`
        } : m));
        setBusy(false);
        setVoiceState(browserWakeRef.current ? "wake_listening" : "idle");
        return;
      }

      // Parse TASKS_LIST format from backend
      let reply: string = (data.reply || data.response || "Done.").replace(/\[STICKER:\w+\]/g,"").trim();
      if (reply.startsWith("TASKS_LIST:")) {
        const items = reply.replace("TASKS_LIST:","").split("|").filter(Boolean);
        const cleaned = items.map(i => i.replace(/^\d+\.\s*/,"").trim());
        setTaskList(cleaned);
        reply = cleaned.length
          ? "**Your Tasks:**\n" + cleaned.map((t,i) => `${i+1}. ${t}`).join("\n")
          : "No tasks yet.";
      } else if (reply.includes("TASKS_EMPTY")) {
        setTaskList([]);
        reply = "Your to-do list is empty! Say 'add task [name]' to add one.";
      }

      setChat(c => c.map(m => m.id===aid ? { ...m, content:reply } : m));
      speakRef.current(reply);

      // Refresh all data
      void Promise.allSettled([refreshDashboard(), refreshWakeStatus(), fetchTasks(), fetchNotes()]);

    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error.";
      setChat(c => c.map(m => m.id===aid ? { ...m, content:`⚠️ Error: ${msg}` } : m));
    } finally {
      setBusy(false);
      setTimeout(() => {
        if (!speakingRef.current)
          setVoiceState(browserWakeRef.current ? "wake_listening" : "idle");
      }, 300);
    }
  }, [refreshDashboard, refreshWakeStatus, fetchTasks, fetchNotes]);

  const execRef = useRef(execCommand);
  useEffect(() => { execRef.current = execCommand; }, [execCommand]);
  const runCmd = useCallback((cmd:string) => void execRef.current(cmd), []);

  // ── Mic permission ────────────────────────────────────────────────────────────
  const requestMic = useCallback(async (): Promise<boolean> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio:true });
      stream.getTracks().forEach(t => t.stop());
      setPermGranted(true); setMicError(null);
      return true;
    } catch (e:any) {
      setMicError(
        e?.name==="NotAllowedError"
          ? "Microphone blocked. Click the padlock icon in the address bar to allow mic access."
          : `Microphone error: ${e?.message || e}`
      );
      return false;
    }
  }, []);

  // ── Wake phrase extractor ─────────────────────────────────────────────────────
  const extractWakeCmd = useCallback((t:string): string|null => {
    const norm = t.trim().toLowerCase();
    for (const phrase of WAKE_PHRASES) {
      if (norm === phrase) return "";
      if (norm.startsWith(phrase+" ") || norm.startsWith(phrase+",")) {
        const esc = phrase.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
        return t.replace(new RegExp("^"+esc+"[\\s,:-]*","i"),"").trim();
      }
    }
    return null;
  }, []);

  // ── Transcript handler ────────────────────────────────────────────────────────
  const handleTranscript = useCallback((transcript:string) => {
    const wakeCmd = extractWakeCmd(transcript);

    // Manual mic button was pressed — treat anything as a command
    if (manualRef.current) {
      manualRef.current = false;
      setVoiceState("processing");
      void execRef.current(transcript, "voice");
      return;
    }

    // We already said "Yes?" and are waiting for the command utterance
    if (awaitCmdRef.current) {
      awaitCmdRef.current = false;
      setVoiceState("processing");
      void execRef.current(transcript, "voice");
      return;
    }

    // Continuous wake word mode
    if (browserWakeRef.current && wakeCmd !== null) {
      if (wakeCmd) {
        // "Hey Tars <command>" all in one utterance
        setVoiceState("processing");
        void execRef.current(wakeCmd, "voice");
      } else {
        // Just said wake word — wait for next utterance
        awaitCmdRef.current = true;
        setVoiceState("command_listening");
        speakRef.current("Yes?");
      }
    }
  }, [extractWakeCmd]);

  const handleTranscriptRef = useRef(handleTranscript);
  useEffect(() => { handleTranscriptRef.current = handleTranscript; }, [handleTranscript]);

  // ── Speech recognition (rebuilt when browserWake toggles) ────────────────────
  useEffect(() => {
    const SRC = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SRC) return;

    const r = new SRC();
    r.continuous      = true;
    r.interimResults  = false;
    r.lang            = "en-US";
    r.maxAlternatives = 1;

    r.onstart = () => {
      setMicError(null);
      if (!speakingRef.current)
        setVoiceState(browserWakeRef.current ? "wake_listening" : "idle");
    };

    r.onresult = (e:any) => {
      for (let i=e.resultIndex; i<e.results.length; i++) {
        if (e.results[i].isFinal) {
          const tr = e.results[i][0]?.transcript?.trim();
          if (tr) handleTranscriptRef.current(tr);
        }
      }
    };

    r.onerror = (e:any) => {
      if (e.error==="not-allowed" || e.error==="permission-denied") {
        setBrowserWake(false);
        setMicError("Microphone blocked. Click the padlock icon in the browser address bar and allow microphone access.");
        setVoiceState("idle");
      } else if (e.error==="network") {
        // Browser STT requires internet — this is a known limitation
        setMicError("Voice recognition needs an internet connection (uses Google STT). Check your connection.");
      } else if (e.error==="no-speech") {
        // Harmless — recognition auto-restarts
      } else if (e.error==="aborted") {
        // We stopped it intentionally
      } else {
        console.warn("[SpeechRecognition]", e.error);
      }
    };

    r.onend = () => {
      // Auto-restart if wake mode is on and not currently speaking
      if (browserWakeRef.current && !speakingRef.current) {
        setTimeout(() => { try { r.start(); } catch {} }, 300);
      } else if (!speakingRef.current) {
        setVoiceState("idle");
      }
    };

    recogRef.current = r;

    // Start immediately if wake is already on
    if (browserWake) {
      setTimeout(() => { try { r.start(); } catch {} }, 100);
    }

    return () => { try { r.stop(); } catch {} recogRef.current = null; };
  }, [browserWake]); // Re-create when wake toggled

  const startRecog = useCallback(() => {
    if (!recogRef.current) return;
    window.speechSynthesis?.cancel();
    try { recogRef.current.start(); } catch {}
  }, []);

  const stopRecog = useCallback(() => {
    awaitCmdRef.current=false; manualRef.current=false;
    try { recogRef.current?.stop(); } catch {}
    setVoiceState("idle");
  }, []);

  // ── Manual voice button ───────────────────────────────────────────────────────
  const startManualVoice = useCallback(async () => {
    if (!voiceSupported) {
      setMicError("Speech recognition requires Chrome or Edge browser.");
      return;
    }
    if (!permGranted) {
      const ok = await requestMic();
      if (!ok) return;
    }
    setMicError(null);
    manualRef.current=true; awaitCmdRef.current=false;
    setVoiceState("command_listening");
    startRecog();
  }, [voiceSupported, permGranted, requestMic, startRecog]);

  // ── Wake mode toggle ──────────────────────────────────────────────────────────
  const toggleWakeMode = useCallback(async () => {
    const next = !browserWake;
    setMicError(null);
    if (!voiceSupported) {
      setMicError("Speech recognition requires Chrome or Edge browser.");
      return;
    }
    if (next && !permGranted) {
      const ok = await requestMic();
      if (!ok) return;
    }
    setBrowserWake(next);
    if (!next) { stopRecog(); setVoiceState("idle"); }

    // Also toggle backend porcupine wakeword if available
    if (wakeStatus.available) {
      try {
        await fetch(API.wakeToggle, {
          method:"POST", headers:{ "Content-Type":"application/json" },
          body:JSON.stringify({ enabled:next }),
        });
        void refreshWakeStatus();
      } catch {}
    }
  }, [browserWake, voiceSupported, permGranted, wakeStatus.available,
      requestMic, stopRecog, refreshWakeStatus]);

  // ── Camera (server-side via backend) ─────────────────────────────────────────
  const takePhoto = useCallback(async () => {
    setCameraActive(true);
    const res = await fetch(API.cameraCapture, { method:"POST" });
    const d   = await res.json();
    setChat(c => [...c, { id:makeId(), role:"assistant", ts:nowStr(), content:d.reply }]);
    speakRef.current(d.reply);
    setCameraActive(false);
  }, []);

  // ── Screen recording ──────────────────────────────────────────────────────────
  const toggleRecording = useCallback(async () => {
    const url  = recording ? API.recStop : API.recStart;
    const res  = await fetch(url, { method:"POST" });
    const d    = await res.json();
    setRecording(!recording);
    setChat(c => [...c, { id:makeId(), role:"assistant", ts:nowStr(), content:d.reply }]);
    speakRef.current(d.reply);
  }, [recording]);

  // ── Derived ───────────────────────────────────────────────────────────────────
  const voiceEnabled   = browserWake || wakeStatus.enabled;
  const voiceListening = (voiceState==="wake_listening" || voiceState==="command_listening") || wakeStatus.listening;
  const wakeOrbStatus  = !voiceSupported && !wakeStatus.available ? "OFF"
                        : voiceListening ? "Listening"
                        : voiceEnabled   ? "ON" : "OFF";

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTIONS
  // ═══════════════════════════════════════════════════════════════════════════

  // ── Assistant ────────────────────────────────────────────────────────────────
  const AssistantSection = useMemo(() => (
    <div className="flex flex-col gap-4">
      {/* Quick chips */}
      <div className="flex flex-wrap gap-2">
        {QUICK_CMDS.map(cmd => (
          <button key={cmd} type="button" onClick={() => runCmd(cmd)}
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-white/10 hover:text-white">
            {cmd}
          </button>
        ))}
      </div>

      {/* Chat */}
      <div className="flex min-h-[360px] flex-col gap-3 overflow-y-auto pr-1">
        {chat.map(msg => (
          <MessageBubble key={msg.id} role={msg.role} content={msg.content} />
        ))}
        <div ref={chatEndRef} />
      </div>

      {/* TTS + mic controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setTtsEnabled(p=>!p)} type="button"
          className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition ${ttsEnabled?"border-[#4facfe]/50 text-[#4facfe]":"border-white/10 text-zinc-500 hover:text-white"}`}>
          {ttsEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
          TTS {ttsEnabled ? "on" : "off"}
        </button>
        {!permGranted && voiceSupported && (
          <button onClick={() => void requestMic()} type="button"
            className="rounded-full border border-yellow-500/30 bg-yellow-500/10 px-2.5 py-1 text-xs text-yellow-300">
            🎙️ Grant mic permission
          </button>
        )}
        <button onClick={() => { setChat([{ id:makeId(), role:"assistant", ts:nowStr(), content:"Conversation cleared. Fresh start! 🚀" }]); runCmd("clear chat"); }} type="button"
          className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-500 transition hover:text-white">
          <X className="inline h-3 w-3 mr-1"/>Clear chat
        </button>
      </div>

      {/* Input row */}
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key==="Enter" && draft.trim()) { runCmd(draft); setDraft(""); } }}
          placeholder="Type a command or ask anything…"
          className="h-12 flex-1 rounded-2xl border border-white/10 bg-white/5 px-4 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#4facfe]/40 focus:bg-white/8"
        />
        <button disabled={busy||!draft.trim()} onClick={() => { if(draft.trim()){runCmd(draft);setDraft("");} }} type="button"
          className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5 text-white transition hover:bg-white/10 disabled:opacity-30">
          <Play className="h-4 w-4" />
        </button>
        <button onClick={startManualVoice} type="button"
          className={`grid h-12 w-12 place-items-center rounded-2xl border transition ${voiceState==="command_listening"&&manualRef.current?"border-red-500/50 bg-red-500/10 text-red-400 animate-pulse":"border-white/10 bg-white/5 text-white hover:bg-white/10"}`}>
          {voiceState==="command_listening" && manualRef.current
            ? <MicOff className="h-4 w-4" />
            : <Mic className="h-4 w-4" />}
        </button>
      </div>

      {/* Error banner */}
      <AnimatePresence>
        {micError && (
          <motion.div initial={{opacity:0,y:-8}} animate={{opacity:1,y:0}} exit={{opacity:0}}
            className="flex items-start gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            <span className="flex-1">{micError}</span>
            <button onClick={() => setMicError(null)} type="button"><X className="h-4 w-4 opacity-60" /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [chat, draft, busy, micError, ttsEnabled, voiceState, voiceSupported, permGranted,
      runCmd, startManualVoice, requestMic]);

  // ── OCR Vision ───────────────────────────────────────────────────────────────
  const OCRSection = useMemo(() => (
    <div className="grid gap-4 md:grid-cols-3">
      {([
        { mode:"ocr"            as ScreenMode, icon:ScanSearch, title:"Read Screen",      desc:"Extract all visible text from your screen using OCR." },
        { mode:"summarize"      as ScreenMode, icon:FileText,   title:"Summarize Screen", desc:"Capture and summarize the current page content." },
        { mode:"analyze_actions"as ScreenMode, icon:Eye,        title:"Analyze Actions",  desc:"Identify errors and suggest step-by-step next actions." },
      ]).map(({ mode, icon:Icon, title, desc }) => (
        <button key={mode} type="button" disabled={screenBusy} onClick={() => void analyzeScreen(mode)}
          className="rounded-3xl border border-white/10 bg-white/5 p-5 text-left transition hover:bg-white/10 disabled:opacity-60">
          <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
            {screenBusy ? <RefreshCw className="h-5 w-5 animate-spin text-[#4facfe]" /> : <Icon className="h-5 w-5 text-[#4facfe]" />}
          </div>
          <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
          <p className="mt-2 text-sm text-zinc-400">{desc}</p>
        </button>
      ))}

      {/* Camera + Recording */}
      <button type="button" disabled={cameraActive} onClick={() => void takePhoto()}
        className="rounded-3xl border border-white/10 bg-white/5 p-5 text-left transition hover:bg-white/10 disabled:opacity-60">
        <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
          {cameraActive ? <RefreshCw className="h-5 w-5 animate-spin text-[#a855f7]" /> : <Camera className="h-5 w-5 text-[#a855f7]" />}
        </div>
        <h3 className="mt-4 text-base font-semibold text-white">Take Photo</h3>
        <p className="mt-2 text-sm text-zinc-400">Capture a photo using your webcam via OpenCV.</p>
      </button>

      <button type="button" onClick={() => void toggleRecording()}
        className={`rounded-3xl border p-5 text-left transition hover:bg-white/10 ${recording?"border-red-500/40 bg-red-500/10":"border-white/10 bg-white/5"}`}>
        <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
          {recording ? <VideoOff className="h-5 w-5 text-red-400" /> : <Video className="h-5 w-5 text-[#4facfe]" />}
        </div>
        <h3 className="mt-4 text-base font-semibold text-white">{recording ? "Stop Recording" : "Record Screen"}</h3>
        <p className="mt-2 text-sm text-zinc-400">{recording ? "Recording in progress — click to stop and save." : "Record your screen and save as video."}</p>
      </button>

      <Panel title="How Screen Capture Works" className="md:col-span-3">
        <p className="text-sm leading-6 text-zinc-400">
          Click a button above. Your browser shows a <strong className="text-white">screen sharing popup</strong> —
          select the tab or monitor you want to analyze, then click Share.
          Results appear in the Assistant chat instantly. Screen data is never stored or sent to third parties unless GPT-4o vision is enabled.
        </p>
        {screenBusy && (
          <div className="mt-3 flex items-center gap-2 text-sm text-[#4facfe]">
            <RefreshCw className="h-4 w-4 animate-spin" /> Capturing and analyzing…
          </div>
        )}
      </Panel>
    </div>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [screenBusy, cameraActive, recording]);

  // ── Tasks & Notes ─────────────────────────────────────────────────────────────
  const TasksSection = useMemo(() => (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="My Tasks" action={
        <button onClick={() => runCmd("show tasks")} type="button"
          className="text-xs text-[#4facfe] hover:underline">Refresh</button>
      }>
        <div className="mb-3 flex gap-2">
          <input value={newTask} onChange={e=>setNewTask(e.target.value)}
            onKeyDown={e=>{ if(e.key==="Enter"&&newTask.trim()){runCmd(`add task ${newTask}`);setNewTask("");}}}
            placeholder="Add a task…"
            className="flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#4facfe]/40" />
          <button disabled={!newTask.trim()} type="button"
            onClick={() => { if(newTask.trim()){runCmd(`add task ${newTask}`);setNewTask(""); }}}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/5 text-[#4facfe] disabled:opacity-30">
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {taskList.length ? (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {taskList.map((t,i) => (
              <div key={i} className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
                <button type="button" onClick={() => runCmd(`complete task ${i+1}`)}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-white/20 text-zinc-500 hover:border-green-500 hover:text-green-400">
                  <CheckCircle2 className="h-3 w-3" />
                </button>
                <span className="flex-1 text-sm text-zinc-200">{t}</span>
                <button type="button" onClick={() => runCmd(`remove task ${i+1}`)}
                  className="text-zinc-600 hover:text-red-400">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        ) : <EmptyState text="No tasks yet. Add one above or say 'add task [name]'." icon={CheckCircle2} />}
      </Panel>

      <Panel title="My Notes">
        <div className="mb-3 flex gap-2">
          <input value={newNote} onChange={e=>setNewNote(e.target.value)}
            onKeyDown={e=>{ if(e.key==="Enter"&&newNote.trim()){runCmd(`take a note ${newNote}`);setNewNote("");}}}
            placeholder="Add a note…"
            className="flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#4facfe]/40" />
          <button disabled={!newNote.trim()} type="button"
            onClick={() => { if(newNote.trim()){runCmd(`take a note ${newNote}`);setNewNote(""); }}}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/5 text-[#4facfe] disabled:opacity-30">
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {notesList.length ? (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {notesList.map((n,i) => (
              <div key={i} className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
                <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-[#a855f7]" />
                <span className="flex-1 text-sm text-zinc-200">{n}</span>
                <button type="button" onClick={() => runCmd(`delete note ${i+1}`)}
                  className="text-zinc-600 hover:text-red-400">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        ) : <EmptyState text="No notes yet. Add one above or say 'take a note [text]'." icon={StickyNote} />}
      </Panel>
    </div>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [taskList, notesList, newTask, newNote]);

  // ── Memory ────────────────────────────────────────────────────────────────────
  const MemorySection = useMemo(() => (
    <div className="grid gap-4 lg:grid-cols-3">
      <InfoCard icon={Database}  title="Session Memory" value={`${dashboard?.session_messages??0} msgs`} text="Conversation context kept in this session." />
      <InfoCard icon={Bell}      title="Notifications"  value={`${notifHistory.length} alerts`}          text="Recent reminders and alerts received." />
      <InfoCard icon={Activity}  title="Mood History"   value={`${dashboard?.mood_history?.length??0}`}  text="Mood signals detected during chat." />
      <Panel title="Recent Notifications" className="lg:col-span-2">
        {notifHistory.length ? (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {[...notifHistory].reverse().slice(0,15).map((n,i) => (
              <div key={i} className="rounded-xl border border-white/10 bg-black/20 px-4 py-2 text-sm text-zinc-300">{n}</div>
            ))}
          </div>
        ) : <EmptyState text="No notifications yet." icon={Bell} />}
      </Panel>
      <Panel title="Mood Logs">
        {dashboard?.mood_history?.length ? (
          <div className="space-y-2">
            {[...dashboard.mood_history].reverse().map((m,i) => (
              <div key={i} className="flex justify-between rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm">
                <span className="capitalize text-zinc-200">{m.mood}</span>
                <span className="text-zinc-500">{m.time}</span>
              </div>
            ))}
          </div>
        ) : <EmptyState text="No mood data yet." icon={Activity} />}
      </Panel>
    </div>
  ), [dashboard, notifHistory]);

  // ── Projects ──────────────────────────────────────────────────────────────────
  const ProjectsSection = useMemo(() => (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {PROJECTS.map(p => {
        const statusColor = p.status==="Active"?"text-green-400":p.status==="Ready"?"text-blue-400":p.status==="Planned"?"text-zinc-400":"text-yellow-400";
        return (
          <div key={p.title} className="rounded-3xl border border-white/10 bg-white/5 p-5 transition hover:bg-white/10">
            <div className="flex items-center justify-between">
              <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
                <FolderKanban className="h-5 w-5 text-[#4facfe]" />
              </div>
              <span className={`text-xs font-medium ${statusColor}`}>{p.status}</span>
            </div>
            <h3 className="mt-4 text-base font-semibold text-white">{p.title}</h3>
            <p className="mt-2 text-sm leading-6 text-zinc-400">{p.desc}</p>
          </div>
        );
      })}
    </div>
  ), []);

  // ── AI Tools ──────────────────────────────────────────────────────────────────
  const AIToolsSection = useMemo(() => (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {AI_TOOLS.map(tool => {
        const Icon = tool.icon;
        const isScreen = tool.cmd.startsWith("__");
        const modeMap: Record<string,ScreenMode> = { __OCR__:"ocr", __ANALYZE__:"analyze_actions", __SUMMARIZE__:"summarize" };
        return (
          <button key={tool.title} type="button"
            onClick={() => isScreen ? void analyzeScreen(modeMap[tool.cmd]) : runCmd(tool.cmd)}
            className="rounded-3xl border border-white/10 bg-white/5 p-5 text-left transition hover:-translate-y-0.5 hover:bg-white/10">
            <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
              <Icon className="h-5 w-5 text-[#4facfe]" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-white">{tool.title}</h3>
            <p className="mt-2 text-sm leading-6 text-zinc-400">{tool.desc}</p>
            <p className="mt-3 text-xs text-zinc-600">{isScreen ? "▶ Click to capture screen" : `▶ ${tool.cmd}`}</p>
          </button>
        );
      })}
    </div>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [analyzeScreen, runCmd]);

  // ── Automation ────────────────────────────────────────────────────────────────
  const AutomationSection = useMemo(() => (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {AUTOMATION_CMDS.map(cmd => (
        <button key={cmd} type="button" onClick={() => runCmd(cmd)}
          className="rounded-3xl border border-white/10 bg-white/5 p-5 text-left transition hover:bg-white/10">
          <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
            <Zap className="h-5 w-5 text-[#a855f7]" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-white">{cmd}</h3>
          <p className="mt-2 text-sm leading-6 text-zinc-400">Run this command instantly through the assistant.</p>
        </button>
      ))}
      <div className="rounded-3xl border border-white/10 bg-white/5 p-5">
        <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
          <Terminal className="h-5 w-5 text-[#4facfe]" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-white">Custom Command</h3>
        <input placeholder="Type any command and press Enter…"
          className="mt-3 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#4facfe]/40"
          onKeyDown={e => {
            if (e.key==="Enter") {
              const v=(e.target as HTMLInputElement).value.trim();
              if(v){runCmd(v);(e.target as HTMLInputElement).value="";}
            }
          }}
        />
      </div>
    </div>
  ), [runCmd]);

  // ── Analytics ────────────────────────────────────────────────────────────────
  const AnalyticsSection = useMemo(() => (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <InfoCard icon={CheckCircle2} title="Total Tasks"  value={dashboard?.total_tasks??0}     text="Current saved tasks." />
      <InfoCard icon={Activity}     title="Completed"    value={dashboard?.completed_tasks??0}  text="Tasks completed this session." accent="green" />
      <InfoCard icon={Bell}         title="Reminders"    value={dashboard?.reminders_set??0}    text="Reminders created." accent="violet" />
      <InfoCard icon={Sparkles}     title="AI Messages"  value={dashboard?.session_messages??0} text="Messages in this session." />
      <Panel title="Daily Reminders" className="md:col-span-2">
        {dashboard?.daily_reminders?.length ? (
          <div className="space-y-2">
            {dashboard.daily_reminders.map((r,i) => (
              <div key={i} className="flex justify-between rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm">
                <span className="text-zinc-200">{r.task}</span>
                <span className="text-zinc-500">{r.time}</span>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <EmptyState text="No daily reminders set." icon={Bell} />
            <p className="mt-2 text-xs text-zinc-500">Say: "set daily reminder for standup at 09:00"</p>
          </div>
        )}
      </Panel>
      <Panel title="Focus Mode" className="md:col-span-2">
        <div className="flex items-center gap-3">
          <div className={`h-3 w-3 rounded-full ${dashboard?.focus_mode?"animate-pulse bg-green-500":"bg-zinc-600"}`} />
          <span className="text-sm text-zinc-300">{dashboard?.focus_mode ? "🎯 Focus mode active — notifications paused." : "Inactive"}</span>
        </div>
        <button onClick={() => runCmd("focus mode")} type="button"
          className={`mt-4 rounded-2xl border px-4 py-2 text-sm transition ${dashboard?.focus_mode?"border-green-500/30 text-green-400":"border-white/10 text-white hover:bg-white/10"}`}>
          {dashboard?.focus_mode ? "Disable Focus Mode" : "Enable Focus Mode"}
        </button>
        <p className="mt-2 text-xs text-zinc-500">Or say "focus mode" / "take a break"</p>
      </Panel>
    </div>
  ), [dashboard, runCmd]);

  // ── Code Studio ───────────────────────────────────────────────────────────────
  const CodeSection = useMemo(() => (
    <div className="grid gap-4 lg:grid-cols-3">
      <InfoCard icon={Code2}    title="Frontend" value="Next.js"    text="UI, sidebar, chat, OCR, voice, recording, camera." />
      <InfoCard icon={Terminal} title="Backend"  value="Flask"      text="Command APIs, wake word, STT, TTS, screen analysis." />
      <InfoCard icon={Sparkles} title="AI Layer" value="Groq+GPT4o" text="LLM routing, OCR summarization, screen understanding." />
      <Panel title="Quick Commands — Try Saying or Typing These" className="lg:col-span-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            "open calculator","open chrome","open notepad",
            "search for AI news","play Arijit Singh","system info",
            "set reminder to call John in 5 minutes","add task finish the report",
            "take a screenshot","volume up","lock screen","what time is it",
            "plan my day","take a break","give me a fun fact","write a python hello world",
          ].map(cmd => (
            <button key={cmd} type="button" onClick={() => runCmd(cmd)}
              className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-left text-xs text-zinc-300 transition hover:bg-white/5 hover:text-white">
              {cmd}
            </button>
          ))}
        </div>
      </Panel>
      <Panel title="Install & Run" className="lg:col-span-3">
        <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/30 p-4 text-xs leading-6 text-zinc-300">{`# 1. Backend (Python 3.10+)
pip install flask flask-cors groq openai elevenlabs pyttsx3 \\
            easyocr opencv-python-headless pillow numpy \\
            speechrecognition pyaudio pycaw comtypes psutil \\
            pygame mss python-dotenv pvporcupine
python app.py

# 2. Frontend (Node 18+)
npm install && npm run dev

# 3. .env file
GROQ_API_KEY=your_groq_key
OPENAI_API_KEY=your_openai_key          # optional, enables GPT-4o vision
ELEVENLABS_API_KEY=your_elevenlabs_key  # optional, high-quality TTS
WAKEWORD_MODEL_PATH=./hey_tars.ppn     # optional, Porcupine wake word
BACKEND_PORT=5000`}</pre>
      </Panel>
    </div>
  ), [runCmd]);

  // ── Settings ──────────────────────────────────────────────────────────────────
  const SettingsSection = useMemo(() => (
    <div className="grid gap-4 md:grid-cols-3">
      <Panel title="Wake Word">
        <p className="text-sm leading-6 text-zinc-400">
          Enable continuous listening for <strong className="text-white">'Hey Tars'</strong>. Works in Chrome and Edge browsers using the Web Speech API (requires internet).
        </p>
        <div className="mt-3 space-y-1 text-xs text-zinc-500">
          <div>Status: <span className={voiceEnabled?"text-green-400":"text-zinc-400"}>{voiceEnabled?"Active":"Inactive"}</span></div>
          <div>Listening: <span className={voiceListening?"text-red-400":"text-zinc-400"}>{voiceListening?"Yes":"No"}</span></div>
          <div>Porcupine backend: <span className={wakeStatus.available?"text-green-400":"text-zinc-400"}>{wakeStatus.available?"Ready":"Not configured"}</span></div>
        </div>
        <button onClick={() => void toggleWakeMode()} type="button"
          className={`mt-4 w-full rounded-2xl border px-4 py-2 text-sm transition ${voiceEnabled?"border-green-500/30 bg-green-500/10 text-green-300":"border-white/10 bg-white/5 text-white hover:bg-white/10"}`}>
          {voiceEnabled ? "🟢 Wake Mode ON — Click to Disable" : "Enable Wake Mode"}
        </button>
        {micError && <p className="mt-2 text-xs text-red-400">{micError}</p>}
      </Panel>

      <Panel title="Microphone">
        <p className="text-sm leading-6 text-zinc-400">
          Permission: <span className={permGranted?"text-green-400":"text-yellow-400"}>{permGranted?"✓ Granted":"Not yet granted"}</span>
        </p>
        <p className="mt-1 text-sm text-zinc-400">
          Browser STT: <span className={voiceSupported?"text-green-400":"text-red-400"}>{voiceSupported?"Supported (Chrome/Edge)":"Not supported"}</span>
        </p>
        <p className="mt-1 text-sm text-zinc-500">
          Note: Chrome's Web Speech API requires internet to process audio via Google's servers. "network" errors mean no connection.
        </p>
        {!permGranted && (
          <button onClick={() => void requestMic()} type="button"
            className="mt-4 w-full rounded-2xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-sm text-yellow-300">
            🎙️ Grant Mic Permission
          </button>
        )}
      </Panel>

      <Panel title="Voice Output (TTS)">
        <p className="text-sm leading-6 text-zinc-400">
          Uses the browser's built-in speech synthesis. Enable ElevenLabs in .env for a much higher-quality voice.
        </p>
        <button onClick={() => setTtsEnabled(p=>!p)} type="button"
          className={`mt-4 w-full rounded-2xl border px-4 py-2 text-sm transition ${ttsEnabled?"border-[#4facfe]/40 bg-[#4facfe]/10 text-[#4facfe]":"border-white/10 text-zinc-400 hover:bg-white/10"}`}>
          TTS: {ttsEnabled?"ON — Click to Disable":"OFF — Click to Enable"}
        </button>
        <div className="mt-4">
          <p className="mb-2 text-xs text-zinc-500">Test voice:</p>
          <button onClick={() => speakRef.current("Hello! I am T.A.R.S-D, your AI assistant.")} type="button"
            className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-300 hover:bg-white/10">
            ▶ Test TTS
          </button>
        </div>
      </Panel>

      <Panel title="Backend Connection" className="md:col-span-3">
        <div className="flex items-center gap-3">
          {backendOnline===null ? <RefreshCw className="h-4 w-4 animate-spin text-zinc-400" /> :
           backendOnline ? <Wifi className="h-5 w-5 text-green-400" /> : <WifiOff className="h-5 w-5 text-red-400" />}
          <span className={`text-sm ${backendOnline?"text-green-400":backendOnline===false?"text-red-400":"text-zinc-400"}`}>
            {backendOnline===null?"Checking…":backendOnline?"Backend connected — all features active":"Backend offline — start Flask server: python app.py"}
          </span>
          <button onClick={() => void checkBackend()} type="button"
            className="ml-auto rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-400 hover:text-white">
            Retry
          </button>
        </div>
      </Panel>
    </div>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [voiceEnabled, voiceListening, wakeStatus, micError, permGranted, voiceSupported, ttsEnabled, backendOnline]);

  // ── Workspace overview ────────────────────────────────────────────────────────
  const WorkspaceSection = useMemo(() => (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {[
        { icon:Home,         title:"Assistant",   value:"Chat",      text:"Main command and conversation area.", section:"Assistant" },
        { icon:Database,     title:"Memory",      value:"Logs",      text:"Notifications, moods, session memory.", section:"Memory" },
        { icon:FolderKanban, title:"Projects",    value:"Modules",   text:"Current and future project modules.", section:"Projects" },
        { icon:Eye,          title:"OCR Vision",  value:"Screen AI", text:"Read, summarize, analyze screen + camera.", section:"OCR Vision" },
        { icon:Wrench,       title:"Automation",  value:"Actions",   text:"Run app, file, web, reminder commands.", section:"Automation" },
        { icon:BarChart3,    title:"Analytics",   value:"Stats",     text:"Tasks, reminders, focus, mood tracking.", section:"Analytics" },
        { icon:CheckCircle2, title:"Tasks/Notes", value:"Organize",  text:"Task list and notes management.", section:"Tasks" },
        { icon:Code2,        title:"Code Studio", value:"Dev",       text:"Setup, commands, and quick tests.", section:"Code Studio" },
        { icon:Wrench,       title:"Settings",    value:"Config",    text:"Voice, mic, TTS, and backend settings.", section:"Settings" },
      ].map(c => (
        <button key={c.title} type="button" onClick={() => setActiveSection(c.section as SidebarSection)}
          className="rounded-3xl border border-white/10 bg-white/5 p-5 text-left transition hover:bg-white/10">
          <div className="flex items-center justify-between gap-4">
            <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
              <c.icon className="h-5 w-5 text-[#4facfe]" />
            </div>
            <div className="text-right text-sm font-medium text-[#4facfe]">{c.value}</div>
          </div>
          <h3 className="mt-4 text-base font-semibold text-white">{c.title}</h3>
          <p className="mt-2 text-sm leading-6 text-zinc-400">{c.text}</p>
        </button>
      ))}
    </div>
  ), []);

  // ── Section router ────────────────────────────────────────────────────────────
  const renderSection = () => {
    switch (activeSection) {
      case "Assistant":   return AssistantSection;
      case "Memory":      return MemorySection;
      case "Projects":    return ProjectsSection;
      case "AI Tools":    return AIToolsSection;
      case "OCR Vision":  return OCRSection;
      case "Code Studio": return CodeSection;
      case "Automation":  return AutomationSection;
      case "Analytics":   return AnalyticsSection;
      case "Settings":    return SettingsSection;
      case "Workspace":   return WorkspaceSection;
      case "Tasks":       return TasksSection;
      default:            return AssistantSection;
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className="relative min-h-screen bg-[radial-gradient(1200px_circle_at_20%_0%,rgba(79,172,254,0.10),transparent_60%),radial-gradient(900px_circle_at_90%_20%,rgba(168,85,247,0.10),transparent_55%),linear-gradient(to_bottom,rgba(3,7,18,1),rgba(1,5,15,1))]">
      <div className="relative z-10 p-4 sm:p-6">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col gap-6 md:flex-row md:items-stretch">

            {/* Desktop sidebar */}
            <div className="hidden flex-none md:block">
              <Sidebar open={sidebarOpen}
                onToggle={() => setSidebarOpen(p=>!p)}
                activeSection={activeSection}
                onSelect={setActiveSection} />
            </div>

            {/* Mobile sidebar overlay */}
            <AnimatePresence>
              {sidebarOpen && (
                <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
                  className="fixed inset-0 z-40 bg-black/70 p-4 md:hidden"
                  onClick={() => setSidebarOpen(false)}>
                  <div onClick={e=>e.stopPropagation()}>
                    <Sidebar open onToggle={() => setSidebarOpen(false)}
                      activeSection={activeSection}
                      onSelect={s => { setActiveSection(s); setSidebarOpen(false); }} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Main content */}
            <div className="min-w-0 flex-1">
              <GlassCard className="flex flex-col p-4 sm:p-5" glow="blue">
                {/* Header */}
                <div className="mb-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setSidebarOpen(true)}
                      className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/5 md:hidden">
                      <Menu className="h-5 w-5" />
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold tracking-widest text-zinc-400">T.A.R.S-D</span>
                        <div className={`h-1.5 w-1.5 rounded-full ${backendOnline?"bg-green-500":backendOnline===false?"bg-red-500":"bg-yellow-500"}`} title={backendOnline?"Backend online":"Backend offline"} />
                      </div>
                      <div className="text-sm font-semibold text-white">{activeSection}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="hidden sm:block">
                      <span className={`font-mono text-xs ${voiceState==="idle"?"text-zinc-500":voiceState==="speaking"?"text-green-400":voiceState==="processing"?"text-yellow-400":"text-blue-400"}`}>
                        {VOICE_LABELS[voiceState]}
                      </span>
                    </div>
                    <MicOrb listening={voiceListening} enabled={voiceEnabled}
                      wakeStatus={wakeOrbStatus} onToggle={() => void toggleWakeMode()} />
                  </div>
                </div>

                {/* Section content */}
                <div className="mt-2 flex-1 overflow-y-auto">
                  {renderSection()}
                </div>
              </GlassCard>
            </div>

            {/* Right status panel */}
            <div className="hidden w-72 flex-none xl:block">
              <GlassCard className="p-4" glow="violet">
                <div className="mb-4 flex items-center justify-between">
                  <div className="text-sm font-semibold text-white">Live Status</div>
                  <div className={`h-2 w-2 rounded-full ${backendOnline?"animate-pulse bg-green-500":backendOnline===false?"bg-red-500":"bg-zinc-600"}`} />
                </div>

                {/* Uptime */}
                <div className="mb-4">
                  <div className="mb-1 flex items-center gap-2 text-xs text-zinc-400">
                    <Clock className="h-3.5 w-3.5" /><span>Session Uptime</span>
                  </div>
                  <div className="font-mono text-2xl text-white">{fmtUptime(sessionUptime)}</div>
                </div>

                {/* Voice state */}
                <div className="mb-4">
                  <div className="mb-1 flex items-center gap-2 text-xs text-zinc-400">
                    <Mic className="h-3.5 w-3.5" /><span>Voice</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className={`h-2 w-2 rounded-full ${voiceEnabled?(voiceListening?"animate-pulse bg-red-400":"bg-green-500"):"bg-zinc-600"}`} />
                    <span className="text-sm font-medium text-white">
                      {voiceEnabled ? (voiceListening?"Listening":"On") : "Off"}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-zinc-500">{VOICE_LABELS[voiceState]}</div>
                </div>

                {/* System meters */}
                <Meter icon={Cpu}        label="CPU" value={cpuUsage} />
                <Meter icon={MemoryStick} label="RAM" value={ramUsage} violet />

                {/* Quick stats */}
                <div className="mt-4 border-t border-white/10 pt-4">
                  <div className="mb-3 text-xs font-semibold text-zinc-400">Quick Stats</div>
                  <MiniStat label="Tasks"      value={dashboard?.total_tasks??0} />
                  <MiniStat label="Notes"      value={dashboard?.notes_count??notesList.length} />
                  <MiniStat label="Alerts"     value={notifHistory.length} />
                  <MiniStat label="Messages"   value={dashboard?.session_messages??0} />
                  <MiniStat label="Reminders"  value={dashboard?.reminders_set??0} />
                  <MiniStat label="Focus Mode" value={dashboard?.focus_mode?"ON":"OFF"} />
                </div>

                {/* Quick screen tools */}
                <div className="mt-4 border-t border-white/10 pt-4">
                  <div className="mb-3 text-xs font-semibold text-zinc-400">Quick Screen Tools</div>
                  {(["Read Screen","Summarize","Analyze"] as const).map((label,i) => {
                    const modes: ScreenMode[] = ["ocr","summarize","analyze_actions"];
                    return (
                      <button key={label} type="button" disabled={screenBusy}
                        onClick={() => void analyzeScreen(modes[i])}
                        className="mb-2 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left text-xs text-zinc-300 transition hover:bg-white/10 disabled:opacity-40">
                        {screenBusy ? "⏳ Capturing…" : label}
                      </button>
                    );
                  })}
                  <button type="button" disabled={cameraActive} onClick={() => void takePhoto()}
                    className="mb-2 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left text-xs text-zinc-300 transition hover:bg-white/10 disabled:opacity-40">
                    {cameraActive ? "⏳ Capturing…" : "📷 Take Photo"}
                  </button>
                  <button type="button" onClick={() => void toggleRecording()}
                    className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition hover:bg-white/10 ${recording?"border-red-500/30 text-red-400":"border-white/10 text-zinc-300"}`}>
                    {recording ? "⏹ Stop Recording" : "🎥 Record Screen"}
                  </button>
                </div>
              </GlassCard>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}