"""
T.A.R.S-D  --  app.py  (Main Backend)
Multi-modal agentic hands-free desktop assistant.
STT  TTS  OCR  Screen  Camera  Recording  File  System  Web  Tasks  Notes  AI
"""
from __future__ import annotations
import os, sys, base64, io, datetime, random, pickle, threading, re
import subprocess, webbrowser, time, traceback, shutil, socket
from urllib.parse import quote_plus
from dotenv import load_dotenv
from flask import Flask, request, jsonify
load_dotenv()

# ── Flask ─────────────────────────────────────────────────────────────────────
app = Flask(__name__)
try:
    from flask_cors import CORS
    CORS(app, origins="*")
except ImportError:
    print("[CORS] pip install flask-cors")

# ── Optional imports ──────────────────────────────────────────────────────────
def _try(mod):
    try: return __import__(mod)
    except ImportError: return None

cv2         = _try("cv2")
np_mod      = _try("numpy")
pygame_mod  = _try("pygame")
sr_mod      = _try("speech_recognition")
pyttsx3_mod = _try("pyttsx3")
easyocr_mod = _try("easyocr")
psutil_mod  = _try("psutil")
vosk_mod    = _try("vosk")
pvporcupine = _try("pvporcupine")
pyaudio_mod = _try("pyaudio")

try:
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume
    from comtypes import CLSCTX_ALL
    AUDIO_AVAILABLE = True
except Exception:
    AUDIO_AVAILABLE = False

# pyttsx3
TTS_AVAILABLE = False
_tts_engine   = None
if pyttsx3_mod:
    try:
        _tts_engine = pyttsx3_mod.init()
        _tts_engine.setProperty("rate", 165)
        _tts_engine.setProperty("volume", 0.95)
        TTS_AVAILABLE = True
        print("[TTS] pyttsx3 ready.")
    except Exception as e:
        print(f"[TTS] pyttsx3 failed: {e}")

# ElevenLabs
elevenlabs_client   = None
ELEVENLABS_VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL")
try:
    from elevenlabs.client import ElevenLabs as _ElevenLabs
    _key = os.environ.get("ELEVENLABS_API_KEY") or os.environ.get("ELEVENLAB_API_KEY")
    if _key:
        elevenlabs_client = _ElevenLabs(api_key=_key)
        print("[ElevenLabs] Ready.")
except Exception:
    pass

# Groq
from groq import Groq
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")
groq_client  = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None
print("[Groq]", "Ready." if groq_client else "No GROQ_API_KEY.")

# OpenAI (GPT-4o vision)
_openai_inst = None
def get_openai_client():
    global _openai_inst
    if _openai_inst: return _openai_inst
    key = os.environ.get("OPENAI_API_KEY", "")
    if not key: return None
    try:
        from openai import OpenAI
        _openai_inst = OpenAI(api_key=key, timeout=25.0, max_retries=1)
        return _openai_inst
    except Exception as e:
        print(f"[OpenAI] {e}"); return None

# ── System prompt ─────────────────────────────────────────────────────────────
SYSTEM_PROMPT = (
    "You are T.A.R.S-D, an advanced hands-free desktop AI assistant like Alexa, Siri, and JARVIS combined.\n"
    "Personality: helpful, witty, concise, slightly humorous.\n"
    "Rules:\n"
    "- Respond in plain conversational English, 1-3 sentences for simple commands.\n"
    "- For lists use numbered items. For code use code blocks.\n"
    "- Never say you can't do something without offering an alternative.\n"
    "- Detect emotional state and respond empathetically.\n"
    "- For desktop commands give a brief confirmation.\n"
    "- When asked to summarize, ALWAYS summarize — never refuse.\n"
    "- Max 120 words unless user requests longer output.\n"
    "- Use [STICKER:emoji_name] tokens for emotional moments."
)

# ── Constants ─────────────────────────────────────────────────────────────────
TASKS_FILE    = "tasks.pkl"
NOTES_FILE    = "notes.pkl"
HOME          = os.path.expanduser("~")
MAX_NOTIF_HIST = 100
MAX_SESSION   = 20
GROQ_MODEL    = "llama-3.1-8b-instant"
GROQ_SMART    = "llama-3.3-70b-versatile"

COMMON_EXT = [
    ".doc",".docx",".pdf",".txt",".md",".rtf",
    ".xls",".xlsx",".csv",".ppt",".pptx",".json",".py",
    ".js",".ts",".html",".css",".yaml",".yml",".env",
]

LOCATION_MAP = {
    "project":        os.getcwd(),
    "project folder": os.getcwd(),
    "workspace":      os.getcwd(),
    "downloads":      os.path.join(HOME, "Downloads"),
    "documents":      os.path.join(HOME, "Documents"),
    "desktop":        os.path.join(HOME, "Desktop"),
    "pictures":       os.path.join(HOME, "Pictures"),
    "music":          os.path.join(HOME, "Music"),
    "videos":         os.path.join(HOME, "Videos"),
    "appdata":        os.environ.get("APPDATA", os.path.join(HOME, "AppData", "Roaming")),
    "temp":           os.environ.get("TEMP", "C:\\Windows\\Temp"),
}

BUILTIN_APPS = {
    "notepad":           ("Notepad",           ["notepad.exe"]),
    "notes":             ("Notepad",           ["notepad.exe"]),
    "text editor":       ("Notepad",           ["notepad.exe"]),
    "calculator":        ("Calculator",        ["calc.exe"]),
    "calc":              ("Calculator",        ["calc.exe"]),
    "paint":             ("Paint",             ["mspaint.exe"]),
    "file explorer":     ("File Explorer",     ["explorer.exe"]),
    "explorer":          ("File Explorer",     ["explorer.exe"]),
    "cmd":               ("Command Prompt",    ["cmd.exe"]),
    "command prompt":    ("Command Prompt",    ["cmd.exe"]),
    "console":           ("Command Prompt",    ["cmd.exe"]),
    "powershell":        ("PowerShell",        ["powershell.exe"]),
    "terminal":          ("Windows Terminal",  ["wt.exe"]),
    "windows terminal":  ("Windows Terminal",  ["wt.exe"]),
    "task manager":      ("Task Manager",      ["taskmgr.exe"]),
    "snipping tool":     ("Snipping Tool",     ["snippingtool.exe"]),
    "snip":              ("Snipping Tool",     ["snippingtool.exe"]),
    "screenshot tool":   ("Snipping Tool",     ["snippingtool.exe"]),
    "settings":          ("Settings",          "ms-settings:"),
    "camera":            ("Camera",            "microsoft.windows.camera:"),
    "store":             ("Microsoft Store",   "ms-windows-store:"),
    "clock":             ("Clock",             "ms-clock:"),
    "mail":              ("Mail",              "outlookmail:"),
    "maps":              ("Maps",              "bingmaps:"),
    "control panel":     ("Control Panel",     ["control.exe"]),
    "device manager":    ("Device Manager",    ["devmgmt.msc"]),
    "wordpad":           ("WordPad",           ["write.exe"]),
    "character map":     ("Character Map",     ["charmap.exe"]),
    "magnifier":         ("Magnifier",         ["magnify.exe"]),
}

THIRD_PARTY_APPS = {
    "vscode":               ["code.exe", "Code.exe"],
    "visual studio code":   ["code.exe", "Code.exe"],
    "vs code":              ["code.exe", "Code.exe"],
    "chrome":               ["chrome.exe"],
    "google chrome":        ["chrome.exe"],
    "firefox":              ["firefox.exe"],
    "edge":                 ["msedge.exe"],
    "brave":                ["brave.exe"],
    "opera":                ["opera.exe"],
    "discord":              ["Discord.exe"],
    "spotify":              ["Spotify.exe"],
    "steam":                ["steam.exe"],
    "obs":                  ["obs64.exe", "obs.exe"],
    "vlc":                  ["vlc.exe"],
    "postman":              ["Postman.exe"],
    "slack":                ["slack.exe"],
    "zoom":                 ["Zoom.exe"],
    "teams":                ["Teams.exe"],
    "microsoft teams":      ["Teams.exe"],
    "word":                 ["WINWORD.EXE"],
    "microsoft word":       ["WINWORD.EXE"],
    "excel":                ["EXCEL.EXE"],
    "microsoft excel":      ["EXCEL.EXE"],
    "powerpoint":           ["POWERPNT.EXE"],
    "outlook":              ["OUTLOOK.EXE"],
    "pycharm":              ["pycharm64.exe", "pycharm.exe"],
    "android studio":       ["studio64.exe"],
    "figma":                ["figma.exe"],
    "notion":               ["Notion.exe"],
    "whatsapp":             ["WhatsApp.exe"],
    "telegram":             ["Telegram.exe"],
    "skype":                ["Skype.exe"],
    "gimp":                 ["gimp-2.10.exe", "gimp.exe"],
    "7zip":                 ["7zFM.exe"],
    "winrar":               ["WinRAR.exe"],
    "git bash":             ["git-bash.exe"],
    "github desktop":       ["GitHubDesktop.exe"],
    "docker":               ["Docker Desktop.exe"],
    "cursor":               ["Cursor.exe"],
    "sublime":              ["sublime_text.exe"],
    "notepad++":            ["notepad++.exe"],
    "insomnia":             ["Insomnia.exe"],
    "dbeaver":              ["dbeaver.exe"],
    "warp":                 ["warp.exe"],
}

_TP_ROOTS = [
    os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs"),
    "C:\\Program Files",
    "C:\\Program Files (x86)",
    os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "WindowsApps"),
]

WEBSITE_ALIASES = {
    "google":        "https://www.google.com",
    "youtube":       "https://www.youtube.com",
    "gmail":         "https://mail.google.com",
    "github":        "https://github.com",
    "linkedin":      "https://www.linkedin.com",
    "whatsapp":      "https://web.whatsapp.com",
    "instagram":     "https://www.instagram.com",
    "facebook":      "https://www.facebook.com",
    "x":             "https://x.com",
    "twitter":       "https://x.com",
    "chatgpt":       "https://chatgpt.com",
    "reddit":        "https://www.reddit.com",
    "stackoverflow": "https://stackoverflow.com",
    "medium":        "https://medium.com",
    "netflix":       "https://www.netflix.com",
    "amazon":        "https://www.amazon.in",
    "drive":         "https://drive.google.com",
    "google drive":  "https://drive.google.com",
    "meet":          "https://meet.google.com",
    "google meet":   "https://meet.google.com",
    "docs":          "https://docs.google.com",
    "google docs":   "https://docs.google.com",
    "sheets":        "https://sheets.google.com",
    "slides":        "https://slides.google.com",
    "calendar":      "https://calendar.google.com",
    "maps":          "https://maps.google.com",
    "google maps":   "https://maps.google.com",
    "notion":        "https://www.notion.so",
    "figma":         "https://www.figma.com",
    "vercel":        "https://vercel.com",
    "netlify":       "https://netlify.com",
    "heroku":        "https://heroku.com",
    "aws":           "https://aws.amazon.com",
    "azure":         "https://portal.azure.com",
    "gcp":           "https://console.cloud.google.com",
    "claude":        "https://claude.ai",
    "perplexity":    "https://perplexity.ai",
    "huggingface":   "https://huggingface.co",
    "wikipedia":     "https://www.wikipedia.org",
    "canva":         "https://www.canva.com",
    "trello":        "https://trello.com",
    "twitch":        "https://www.twitch.tv",
    "paypal":        "https://www.paypal.com",
    "zerodha":       "https://kite.zerodha.com",
    "moneycontrol":  "https://www.moneycontrol.com",
}

# ── Global state ──────────────────────────────────────────────────────────────
notifications         : list = []
notification_history  : list = []
session_memory        : list = []
mood_history          : list = []
daily_reminders       : list = []
reminders_set_count   : int  = 0
completed_tasks_count : int  = 0
focus_mode_active     : bool = False
last_context_text     : str  = ""
recording_active      : bool = False
_recording_thread     = None

# Wake-word state (Porcupine + Vosk)
wakeword_enabled   : bool = True
wakeword_listening : bool = False
wakeword_engine    = None
wakeword_thread    = None
wakeword_lock      = threading.Lock()
_tts_lock          = threading.Lock()

# ── Persistence ───────────────────────────────────────────────────────────────
def _load(path, default):
    try:
        with open(path, "rb") as f: return pickle.load(f)
    except Exception: return default

def _save(path, data):
    with open(path, "wb") as f: pickle.dump(data, f)

def load_tasks(): return _load(TASKS_FILE, [])
def save_tasks(t): _save(TASKS_FILE, t)
def load_notes(): return _load(NOTES_FILE, [])
def save_notes(n): _save(NOTES_FILE, n)

# ── TTS ───────────────────────────────────────────────────────────────────────
def speak_text(text: str):
    if not text: return
    clean = re.sub(r"\[STICKER:\w+\]", "", text).strip()
    clean = re.sub(r"[*_#`]", "", clean).strip()[:500]
    if not clean: return

    if elevenlabs_client:
        def _eleven():
            try:
                audio = b"".join(elevenlabs_client.text_to_speech.convert(
                    voice_id=ELEVENLABS_VOICE_ID, text=clean[:400],
                    model_id="eleven_turbo_v2", output_format="mp3_44100_128",
                ))
                if not pygame_mod: return
                if not pygame_mod.mixer.get_init():
                    pygame_mod.mixer.init(frequency=44100)
                snd = pygame_mod.mixer.Sound(io.BytesIO(audio))
                snd.play()
                while pygame_mod.mixer.get_busy(): time.sleep(0.05)
            except Exception as e:
                print(f"[ElevenLabs] {e}")
                _pyttsx3_say(clean)
        threading.Thread(target=_eleven, daemon=True).start()
        return
    _pyttsx3_say(clean)

def _pyttsx3_say(text: str):
    if not TTS_AVAILABLE or not _tts_engine: return
    def _go():
        with _tts_lock:
            try: _tts_engine.say(text[:400]); _tts_engine.runAndWait()
            except Exception as e: print(f"[pyttsx3] {e}")
    threading.Thread(target=_go, daemon=True).start()

# ── AI core ───────────────────────────────────────────────────────────────────
def _ai(prompt: str, extra_sys: str = "", smart: bool = False, max_tok: int = 250) -> str:
    global session_memory
    if not groq_client:
        return "AI unavailable (no GROQ_API_KEY). I can still handle desktop commands!"
    try:
        sys_msg = SYSTEM_PROMPT + ("\n" + extra_sys if extra_sys else "")
        msgs = [{"role": "system", "content": sys_msg}]
        if session_memory:
            msgs.extend(session_memory[-(MAX_SESSION * 2):])
        msgs.append({"role": "user", "content": prompt})
        resp = groq_client.chat.completions.create(
            model=GROQ_SMART if smart else GROQ_MODEL,
            messages=msgs, temperature=0.65, max_tokens=max_tok, top_p=1,
        )
        reply = resp.choices[0].message.content.strip()
        session_memory.extend([
            {"role": "user", "content": prompt},
            {"role": "assistant", "content": reply},
        ])
        if len(session_memory) > MAX_SESSION * 2:
            session_memory = session_memory[-(MAX_SESSION * 2):]
        return reply
    except Exception as e:
        print(f"[AI] {e}")
        return "I hit a snag. Please try again."

# ── Intent detection ──────────────────────────────────────────────────────────
_INTENTS = [
    ("screen_analysis",  ["analyze my screen","analyse my screen","analyze screen","what do i do next","what should i do next","screen error","look at my screen","analyze this","analyse this"]),
    ("ocr",              ["read my screen","read screen","read the screen","ocr","scan screen","what does this say","extract text","read text on"]),
    ("summarize_screen", ["summarize my screen","summarise my screen","summarize screen","summarize the screen","summarize this page","describe my screen","describe the screen"]),
    ("summarize_context",["summarize this","summarise this","summarize that","give me a summary","sum up","tldr","tl;dr"]),
    ("camera",           ["take photo","take a photo","take picture","take a picture","capture photo","selfie","snapshot","take my picture","photograph"]),
    ("start_recording",  ["start recording","record screen","record my screen","begin recording","capture screen video","record video"]),
    ("stop_recording",   ["stop recording","end recording","finish recording","stop video"]),
    ("system_info",      ["system info","system information","cpu usage","ram usage","memory usage","disk usage","battery level","battery status","my ip","ip address","network info"]),
    ("clipboard",        ["copy to clipboard","clipboard content","show clipboard","what's in clipboard","read clipboard"]),
    ("notification_summary",["summarize notifications","show notifications","latest notifications","my notifications","recent alerts"]),
    ("file_management",  ["rename file","rename folder","move file","move folder","delete file","delete folder","remove file","copy file","create folder","new folder","list files","find file","search file"]),
    ("open_app",         ["open ","launch ","start ","run "]),
    ("web_search",       ["search for","search the web","google for","google search","look up","find on web","search web","search internet","search online"]),
    ("play_music",       ["play ","play song","play music","play a song","play me "]),
    ("time_date",        ["what time","current time","the time","time now","what date","today date","today's date","current date","what day","what year","what month"]),
    ("weather",          ["weather","temperature outside","will it rain","forecast","how hot","how cold","umbrella"]),
    ("system_control",   ["increase volume","decrease volume","volume up","volume down","set volume","mute","unmute","lock laptop","lock computer","lock screen","restart","shutdown","shut down","hibernate","sleep mode","take screenshot","screenshot","empty recycle","clear temp","kill process","end task","close app"]),
    ("task_reminder",    ["add task","new task","create task","show tasks","list tasks","my tasks","remove task","delete task","complete task","to-do","todo","set reminder","set alarm","remind me","daily reminder","upcoming reminders"]),
    ("notes",            ["take a note","add note","save note","show notes","list notes","my notes","note this","remember this","delete note","clear notes"]),
    ("plan_day",         ["plan my day","daily plan","schedule my day","plan today","what's my plan"]),
    ("focus_break",      ["focus mode","start focus","activate focus","take a break","break mode","need a break","pomodoro"]),
    ("mood",             ["i'm bored","im bored","bored","i'm sad","im sad","i'm tired","im tired","i'm stressed","im stressed","i'm lonely","im lonely","i feel","how am i doing","my mood","i'm happy","im happy","i'm anxious","im anxious","mentally exhausted","burnout","overwhelmed"]),
    ("entertainment",    ["riddle","give me a riddle","quiz","trivia","fun fact","random fact","truth or dare","would you rather","play a game"]),
    ("code_help",        ["write code","debug this","fix this code","explain this code","generate code","code for","function to","python script","javascript for","how to code","write a script"]),
    ("math",             ["calculate","what is","compute","solve","percentage of","square root","factorial"]),
    ("suggestion",       ["give me a tip","any suggestions","suggest something","any advice","inspire me","motivate me","give me a quote","motivation"]),
    ("dashboard",        ["dashboard","my stats","show stats","system stats"]),
    ("clear_chat",       ["clear chat","clear history","new conversation","reset chat","forget everything"]),
    ("help",             ["help","what can you do","commands","list commands","tars help"]),
]

def detect_intent(query: str) -> str:
    q = query.lower().strip()
    for intent, triggers in _INTENTS:
        for t in triggers:
            if t in q: return intent
    if re.search(r"\b[\w.-]+\.(com|org|net|io|dev|ai|co|in|uk|us)\b", q):
        return "open_app"
    return "conversation"

# ── Launch helpers ────────────────────────────────────────────────────────────
def _shell(target):
    try: os.startfile(target); return True, ""
    except Exception as e: return False, str(e)

def _proc(args):
    try:
        subprocess.Popen(args, shell=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True, ""
    except Exception as e: return False, str(e)

def _find_tp_exe(exe_names):
    for root in _TP_ROOTS:
        if not os.path.isdir(root): continue
        for dp, _, files in os.walk(root):
            fl = [f.lower() for f in files]
            for exe in exe_names:
                if exe.lower() in fl:
                    return os.path.join(dp, files[fl.index(exe.lower())])
    return None

def _strip_verb(q):
    return re.sub(r"^(open|launch|start|run|show|display)\s+", "", q.strip(), flags=re.I).strip()

# ── Find file smart ───────────────────────────────────────────────────────────
def _find_file(name: str, roots=None) -> str | None:
    roots = roots or [HOME, os.path.join(HOME,"Downloads"), os.path.join(HOME,"Documents"),
                      os.path.join(HOME,"Desktop"), os.getcwd()]
    name_l = name.lower()
    for root in roots:
        if not os.path.isdir(root): continue
        for dp, dirs, files in os.walk(root):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d not in {"node_modules",".git","__pycache__"}]
            for f in files:
                if name_l in f.lower(): return os.path.join(dp, f)
    return None

# ── Open command ──────────────────────────────────────────────────────────────
def _resolve_open(target: str) -> str:
    tl = target.lower().strip()
    skip = {"focus mode","break mode","daily plan"}
    if tl in skip: return ""

    # 1. Folder
    for key, path in LOCATION_MAP.items():
        if tl == key or tl.endswith(" " + key):
            if os.path.exists(path):
                ok, err = _shell(path)
                return f"Opening {key}." if ok else f"Couldn't open {key}: {err}"

    # 2. Built-in app
    if tl in BUILTIN_APPS:
        name, launch = BUILTIN_APPS[tl]
        ok, err = _shell(launch) if isinstance(launch, str) else _proc(launch)
        return f"Opening {name}." if ok else f"Found {name} but couldn't launch: {err}"

    # 3. Third-party app
    for key, exes in THIRD_PARTY_APPS.items():
        if tl == key or key in tl or tl in key:
            exe = _find_tp_exe(exes)
            if exe:
                ok, err = _proc([exe])
                return f"Opening {key}." if ok else f"Found {key} but couldn't launch: {err}"
            return f"I couldn't find {key} installed. Want me to search online?"

    # 4. Website alias
    if tl in WEBSITE_ALIASES:
        webbrowser.open(WEBSITE_ALIASES[tl])
        return f"Opening {tl} in your browser."

    # 5. Bare domain
    if re.match(r"^[\w.-]+\.(com|org|net|io|dev|ai|co|in|uk|us)$", tl):
        webbrowser.open("https://" + tl)
        return f"Opening {tl}."

    if tl.startswith(("http://", "https://")):
        webbrowser.open(target)
        return f"Opening {target}."

    # 6. File (only if file keyword present)
    fwords = {"file","pdf","doc","document","txt","csv","xlsx","pptx","folder","report","notes","script","py","json"}
    if any(w in tl for w in fwords):
        found = _find_file(target)
        if found:
            ok, err = _shell(found)
            return f"Opening {os.path.basename(found)}." if ok else f"Found file but couldn't open: {err}"
        return f"Couldn't find a file matching '{target}'."

    return f"I'm not sure what '{target}' refers to. Is it an app, website, or file?"

def open_app_command(query: str) -> str | None:
    target = _strip_verb(query)
    if not target: return None
    result = _resolve_open(target)
    return result if result else None

# ── File management ───────────────────────────────────────────────────────────
def file_management_command(query: str) -> str:
    q = query.strip()
    ql = q.lower()

    m = re.search(r"(?:list|show)\s+files?\s+(?:in\s+)?(.+)$", ql)
    if m:
        loc = m.group(1).strip()
        path = LOCATION_MAP.get(loc, os.path.join(HOME, loc))
        if os.path.isdir(path):
            items = os.listdir(path)[:20]
            return ("Files in " + loc + ":\n" + "\n".join("• " + i for i in items)) if items else f"{loc} is empty."
        return f"Couldn't find: {loc}"

    m = re.search(r"(?:find|search)\s+(?:file\s+)?(?:for\s+)?(.+)$", ql)
    if m:
        found = _find_file(m.group(1).strip())
        return f"Found: {found}" if found else f"No file matching '{m.group(1).strip()}' found."

    m = re.search(r"(?:create|make|new)\s+folder\s+(?:named?\s+)?(.+)$", ql)
    if m:
        folder = m.group(1).strip()
        path = os.path.join(os.getcwd(), folder)
        try: os.makedirs(path, exist_ok=True); return f"Folder '{folder}' created."
        except Exception as e: return f"Couldn't create folder: {e}"

    m = re.search(r"rename\s+(?:the\s+)?(?:file|folder)?\s*(.+?)\s+to\s+(.+)$", q, re.I)
    if m:
        src = _find_file(m.group(1).strip()) or m.group(1).strip()
        if not os.path.exists(src): return f"Couldn't find '{m.group(1).strip()}'."
        dest = os.path.join(os.path.dirname(src), m.group(2).strip())
        try: os.rename(src, dest); return f"Renamed to '{m.group(2).strip()}'."
        except Exception as e: return f"Rename failed: {e}"

    m = re.search(r"move\s+(?:the\s+)?(?:file|folder)?\s*(.+?)\s+to\s+(.+)$", q, re.I)
    if m:
        src = _find_file(m.group(1).strip()) or m.group(1).strip()
        if not os.path.exists(src): return f"Couldn't find '{m.group(1).strip()}'."
        dest_dir = LOCATION_MAP.get(m.group(2).strip().lower(), m.group(2).strip())
        dest = os.path.join(dest_dir, os.path.basename(src))
        try: shutil.move(src, dest); return f"Moved '{os.path.basename(src)}' to {m.group(2).strip()}."
        except Exception as e: return f"Move failed: {e}"

    m = re.search(r"(?:delete|remove)\s+(?:the\s+)?(?:file|folder)?\s*(.+)$", q, re.I)
    if m:
        src = _find_file(m.group(1).strip()) or m.group(1).strip()
        if not os.path.exists(src): return f"Couldn't find '{m.group(1).strip()}'."
        try:
            shutil.rmtree(src) if os.path.isdir(src) else os.remove(src)
            return f"Deleted '{m.group(1).strip()}'."
        except Exception as e: return f"Delete failed: {e}"

    return "File command not understood. Try: find, list, rename, move, delete, or create folder."

# ── System info ───────────────────────────────────────────────────────────────
def system_info_command(query: str) -> str:
    if not psutil_mod:
        return "System info unavailable. Install psutil: pip install psutil"
    q = query.lower()
    info = []
    if any(w in q for w in ["cpu","processor","system info","system information"]):
        info.append(f"CPU: {psutil_mod.cpu_percent(interval=0.5)}% usage, {psutil_mod.cpu_count()} cores")
    if any(w in q for w in ["ram","memory","system info","system information"]):
        mem = psutil_mod.virtual_memory()
        info.append(f"RAM: {mem.percent}% used ({mem.used//1024**3}GB / {mem.total//1024**3}GB)")
    if any(w in q for w in ["disk","storage","system info","system information"]):
        try:
            disk = psutil_mod.disk_usage("/")
            info.append(f"Disk: {disk.percent}% used ({disk.used//1024**3}GB / {disk.total//1024**3}GB)")
        except Exception:
            pass
    if any(w in q for w in ["battery","system info","system information"]):
        bat = psutil_mod.sensors_battery() if hasattr(psutil_mod, "sensors_battery") else None
        if bat:
            info.append(f"Battery: {bat.percent:.0f}% {'(charging)' if bat.power_plugged else '(on battery)'}")
    if any(w in q for w in ["ip","network","system info","system information"]):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("8.8.8.8", 80))
            info.append(f"IP: {s.getsockname()[0]}")
            s.close()
        except Exception:
            info.append("IP: unable to determine")
    if not info:
        cpu = psutil_mod.cpu_percent(interval=0.5)
        mem = psutil_mod.virtual_memory()
        info = [f"CPU: {cpu}%", f"RAM: {mem.percent}% ({mem.used//1024**3}/{mem.total//1024**3}GB)"]
    return "\n".join(info)

# ── System control ────────────────────────────────────────────────────────────
def system_control_command(query: str) -> str:
    q = query.lower()

    # Screenshot
    if "screenshot" in q and "video" not in q:
        try:
            import mss
            ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
            path = os.path.join(HOME, "Desktop", f"tars_shot_{ts}.png")
            with mss.mss() as sct:
                sct.shot(output=path)
            return f"Screenshot saved to Desktop as tars_shot_{ts}.png."
        except ImportError:
            try: subprocess.Popen(["snippingtool.exe"]); return "Snipping Tool opened."
            except Exception: return "Install mss for screenshots: pip install mss"

    # Recycle bin
    if "recycle" in q:
        try:
            subprocess.run(["powershell", "-Command",
                            "Clear-RecycleBin -Force -ErrorAction SilentlyContinue"],
                           capture_output=True)
            return "Recycle Bin emptied."
        except Exception as e: return f"Failed: {e}"

    # Temp files
    if "temp" in q and "clear" in q:
        temp = os.environ.get("TEMP", "C:\\Windows\\Temp")
        cleared = 0
        for f in os.listdir(temp):
            try:
                fp = os.path.join(temp, f)
                if os.path.isfile(fp): os.remove(fp); cleared += 1
            except Exception: pass
        return f"Cleared {cleared} temp files."

    # Kill process
    m = re.search(r"(?:kill|close|end)\s+(?:process\s+|app\s+|task\s+)?(.+)$", q)
    if m:
        pname = m.group(1).strip()
        try:
            r = subprocess.run(["taskkill", "/F", "/IM", pname + ".exe"],
                                capture_output=True, text=True)
            return f"Closed {pname}." if r.returncode == 0 else f"Couldn't find {pname} running."
        except Exception as e: return f"Failed: {e}"

    # Power
    power = {
        "lock":      (["rundll32.exe","user32.dll,LockWorkStation"], "Locking your screen."),
        "restart":   (["shutdown","/r","/t","0"],  "Restarting now."),
        "shutdown":  (["shutdown","/s","/t","0"],  "Shutting down."),
        "shut down": (["shutdown","/s","/t","0"],  "Shutting down."),
        "hibernate": (["shutdown","/h"],            "Hibernating."),
        "sleep":     (["rundll32.exe","powrprof.dll,SetSuspendState","0","1","0"], "Sleeping."),
    }
    for kw, (cmd, msg) in power.items():
        if kw in q:
            ok, err = _proc(cmd)
            return msg if ok else f"Failed: {err}"

    # Volume
    if any(w in q for w in ["volume","mute","unmute"]):
        if not AUDIO_AVAILABLE:
            return "Volume control needs pycaw: pip install pycaw comtypes"
        try:
            devices = AudioUtilities.GetSpeakers()
            iface   = devices.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
            vc      = iface.QueryInterface(IAudioEndpointVolume)
            if "unmute" in q: vc.SetMute(0, None); return "Unmuted."
            if "mute"   in q: vc.SetMute(1, None); return "Muted."
            cur = vc.GetMasterVolumeLevelScalar()
            pct_m = re.search(r"(\d+)\s*%?", q)
            if pct_m:
                nv = max(0.0, min(1.0, int(pct_m.group(1)) / 100))
                vc.SetMasterVolumeLevelScalar(nv, None)
                return f"Volume set to {int(nv*100)}%."
            delta = 0.1 if any(w in q for w in ["up","increase","raise"]) else -0.1
            nv = max(0.0, min(1.0, cur + delta))
            vc.SetMasterVolumeLevelScalar(nv, None)
            return f"Volume {'increased' if delta>0 else 'decreased'} to {int(nv*100)}%."
        except Exception as e: return f"Volume error: {e}"

    return "System command not recognised. Try: screenshot, volume up/down, lock, shutdown, kill [app]."

# ── Web search / music / time / weather ──────────────────────────────────────
def web_search_command(query: str) -> str:
    m = re.search(r"(?:search|google|look up|bing)\s+(?:the web\s+)?(?:for\s+)?(.+)$", query, re.I)
    term = m.group(1).strip() if m else re.sub(
        r"^(search for|search the web for|search|google|look up|find on web|search online)\s*",
        "", query.strip(), flags=re.I).strip()
    if not term: return "What would you like me to search for?"
    webbrowser.open(f"https://www.google.com/search?q={quote_plus(term)}")
    return f"Searching Google for '{term}'."

def play_music_command(query: str) -> str:
    song = re.sub(r"^(play song|play music|play a song|play me|play)\s*", "", query.strip(), flags=re.I).strip()
    if not song: return "What song or artist would you like to play?"
    if _find_tp_exe(["Spotify.exe"]):
        webbrowser.open(f"spotify:search:{quote_plus(song)}")
        return f"Searching Spotify for '{song}'."
    webbrowser.open(f"https://www.youtube.com/results?search_query={quote_plus(song)}")
    return f"Searching YouTube for '{song}'."

def time_date_command(query: str) -> str:
    q = query.lower()
    now = datetime.datetime.now()
    if any(w in q for w in ["date","today","day","month","year"]):
        return now.strftime("Today is %A, %B %d, %Y.")
    return now.strftime("It's %I:%M %p.")

def weather_command(query: str) -> str:
    m = re.search(r"weather\s+(?:in\s+|for\s+|at\s+)?(.+)$", query, re.I)
    city = m.group(1).strip() if m else "my city"
    webbrowser.open(f"https://www.google.com/search?q=weather+{quote_plus(city)}")
    return f"Opening weather for {city} in your browser."

# ── Camera ────────────────────────────────────────────────────────────────────
def camera_command(query: str) -> str:
    if not cv2:
        return "Camera unavailable. Install opencv-python: pip install opencv-python"
    try:
        cap = cv2.VideoCapture(0)
        if not cap.isOpened():
            return "No camera detected. Please connect a webcam and try again."
        time.sleep(0.8)          # warm-up
        for _ in range(5):       # skip first few frames (exposure)
            cap.read()
        ret, frame = cap.read()
        cap.release()
        if not ret or frame is None:
            return "Couldn't capture from camera. Try again."
        ts   = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        pics = os.path.join(HOME, "Pictures")
        os.makedirs(pics, exist_ok=True)
        path = os.path.join(pics, f"tars_photo_{ts}.jpg")
        cv2.imwrite(path, frame)
        return f"Photo saved to Pictures as tars_photo_{ts}.jpg. [STICKER:happy]"
    except Exception as e:
        return f"Camera error: {e}"

# ── Screen recording ──────────────────────────────────────────────────────────
def start_recording_command() -> str:
    global recording_active, _recording_thread
    if recording_active:
        return "Recording is already in progress."
    try:
        import mss as mss_mod
        recording_active = True
        ts   = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        vids = os.path.join(HOME, "Videos")
        os.makedirs(vids, exist_ok=True)
        out_path = os.path.join(vids, f"tars_recording_{ts}.mp4")

        def _record():
            frames = []
            try:
                with mss_mod.mss() as sct:
                    monitor = sct.monitors[1]
                    while recording_active:
                        img = sct.grab(monitor)
                        if np_mod is not None:
                            frames.append(np_mod.array(img))
                        time.sleep(1 / 10)   # 10 fps
            finally:
                if frames and cv2 and np_mod is not None:
                    h, w = frames[0].shape[:2]
                    writer = cv2.VideoWriter(
                        out_path,
                        cv2.VideoWriter_fourcc(*"mp4v"),
                        10, (w, h),
                    )
                    for frm in frames:
                        writer.write(cv2.cvtColor(frm, cv2.COLOR_BGRA2BGR))
                    writer.release()

        _recording_thread = threading.Thread(target=_record, daemon=True)
        _recording_thread.start()
        return "Screen recording started. Say 'stop recording' when done."
    except ImportError:
        recording_active = False
        return "Screen recording needs mss and opencv-python: pip install mss opencv-python"
    except Exception as e:
        recording_active = False
        return f"Recording failed: {e}"

def stop_recording_command() -> str:
    global recording_active
    if not recording_active:
        return "No recording in progress."
    recording_active = False
    return "Recording stopped and saved to your Videos folder."

# ── Clipboard ─────────────────────────────────────────────────────────────────
def clipboard_command(query: str) -> str:
    q = query.lower()
    try:
        import tkinter as tk
        root = tk.Tk(); root.withdraw()
        if any(w in q for w in ["what","read","show","content"]):
            content = root.clipboard_get()
            root.destroy()
            return f"Clipboard: {content[:300]}"
        m = re.search(r"copy\s+(.+?)\s+to\s+clipboard", q)
        if m:
            text = m.group(1)
            root.clipboard_clear(); root.clipboard_append(text)
            root.update(); root.destroy()
            return f"Copied '{text}' to clipboard."
        root.destroy()
        return "Clipboard ready."
    except Exception as e:
        return f"Clipboard error: {e}"

# ── Tasks / reminders ─────────────────────────────────────────────────────────
def task_reminder_command(query: str) -> str:
    global completed_tasks_count, reminders_set_count
    q = query.lower().strip()

    if re.search(r"(add task|new task|create task)\b", q):
        task = re.sub(r"^(add task|new task|create task)\s*", "", q).strip()
        if not task: return "What task should I add?"
        tasks = load_tasks(); tasks.append(task); save_tasks(tasks)
        return f"Task added: '{task}'. You now have {len(tasks)} task(s)."

    if re.search(r"(show tasks|list tasks|my tasks|to-?do)", q):
        tasks = load_tasks()
        if not tasks: return "TASKS_EMPTY: Your to-do list is empty!"
        return "TASKS_LIST:" + "".join(f"{i}. {t}|" for i, t in enumerate(tasks, 1))

    if re.search(r"(remove task|delete task|complete task)", q):
        m = re.search(r"(\d+)", q)
        if not m: return "Which task number? e.g. 'complete task 2'"
        tasks = load_tasks(); idx = int(m.group(1)) - 1
        if 0 <= idx < len(tasks):
            removed = tasks.pop(idx); save_tasks(tasks)
            completed_tasks_count += 1
            return f"Completed: '{removed}'. Great work!"
        return "Invalid task number."

    if re.search(r"(upcoming reminders|show reminders)", q):
        if not daily_reminders: return "No daily reminders set."
        return "Daily reminders:\n" + "\n".join(f"• {r['task']} at {r['time']}" for r in daily_reminders)

    if re.search(r"set daily reminder|daily reminder", q):
        m = re.search(r"(?:for\s+)?(.+?)\s+at\s+(\d{1,2}):(\d{2})", q)
        if m:
            return _set_daily_reminder(m.group(1).strip(), int(m.group(2)), int(m.group(3)))
        return "Please say: 'set daily reminder for [task] at HH:MM'."

    if re.search(r"(set reminder|remind me|set alarm)", q):
        m = re.search(r"(?:to\s+|for\s+)?(.+?)\s+in\s+(\d+)\s*(minute|min|hour|hr)", q)
        m2 = re.search(r"in\s+(\d+)\s*(minute|min|hour|hr)", q)
        if m and m2:
            minutes = int(m2.group(1)) * (60 if "hour" in m2.group(2) or "hr" in m2.group(2) else 1)
            return _set_reminder(m.group(1).strip(), minutes)
        if m2:
            minutes = int(m2.group(1)) * (60 if "hour" in m2.group(2) or "hr" in m2.group(2) else 1)
            return _set_reminder("your task", minutes)
        return "Say: 'remind me to [task] in [N] minutes'."

    return "Task command unclear. Try: add task, show tasks, complete task 1, set reminder."

def _set_reminder(task: str, minutes: int) -> str:
    global reminders_set_count
    reminders_set_count += 1
    at = datetime.datetime.now() + datetime.timedelta(minutes=minutes)
    def _go():
        while datetime.datetime.now() < at: time.sleep(1)
        msg = f"Reminder: {task}"
        _remember_notification(msg)
        speak_text(msg)
        try:
            import winsound
            for _ in range(3): winsound.Beep(1000, 400)
        except Exception: pass
    threading.Thread(target=_go, daemon=True).start()
    return f"Got it! Reminding you about '{task}' in {minutes} minute{'s' if minutes!=1 else ''}."

def _set_daily_reminder(task: str, hour: int, minute: int) -> str:
    global reminders_set_count
    reminders_set_count += 1
    daily_reminders.append({"task": task, "time": f"{hour:02d}:{minute:02d}"})
    def _go():
        while True:
            now = datetime.datetime.now()
            if now.hour == hour and now.minute == minute and now.second < 5:
                msg = f"Daily reminder: {task}"
                _remember_notification(msg)
                speak_text(msg)
                time.sleep(60)
            time.sleep(4)
    threading.Thread(target=_go, daemon=True).start()
    return f"Daily reminder set for '{task}' at {hour:02d}:{minute:02d}."

# ── Notes ─────────────────────────────────────────────────────────────────────
def notes_command(query: str) -> str:
    q = query.lower().strip()
    if re.search(r"(show|list|my)\s+notes?", q):
        notes = load_notes()
        if not notes: return "No notes saved yet."
        return "Your notes:\n" + "\n".join(f"{i+1}. {n}" for i, n in enumerate(notes))
    if re.search(r"(delete|clear|remove)\s+(all\s+)?notes?", q):
        save_notes([]); return "All notes cleared."
    m = re.search(r"delete note (\d+)", q)
    if m:
        notes = load_notes(); idx = int(m.group(1)) - 1
        if 0 <= idx < len(notes):
            removed = notes.pop(idx); save_notes(notes)
            return f"Deleted note: '{removed}'"
        return "Invalid note number."
    note = re.sub(r"^(take a note|add note|save note|note this|remember this|note)\s*", "",
                  query.strip(), flags=re.I).strip()
    if note:
        notes = load_notes(); notes.append(note); save_notes(notes)
        return f"Note saved: '{note}'"
    return "What would you like to note?"

# ── Mood ──────────────────────────────────────────────────────────────────────
def detect_mood(query: str):
    q = query.lower()
    mood_map = {
        "sad":      ["sad","crying","depressed","unhappy","miserable","heartbroken"],
        "tired":    ["tired","exhausted","sleepy","fatigue","drowsy"],
        "stressed": ["stressed","anxious","overwhelmed","pressure","panic","worried","burnout","mentally exhausted"],
        "lonely":   ["lonely","alone","no one","nobody","isolated"],
        "bored":    ["bored","nothing to do","so bored"],
        "angry":    ["angry","mad","furious","frustrated","annoyed","irritated"],
        "happy":    ["happy","excited","great","awesome","amazing","fantastic","good","elated","wonderful"],
    }
    for mood, keywords in mood_map.items():
        if any(kw in q for kw in keywords): return mood
    return None

def mood_response(mood: str) -> str:
    mood_history.append({"mood": mood, "time": datetime.datetime.now().strftime("%H:%M")})
    responses = {
        "sad":      "I hear you. It's okay to feel sad. Take it one breath at a time — I'm right here. [STICKER:hug]",
        "tired":    "Your body is asking for rest. Try a 20-min power nap or close your eyes for a moment. [STICKER:sleepy]",
        "stressed": "Take a pause. Try 3 slow deep breaths: in 4s, hold 4s, out 6s. You've got this. [STICKER:calm]",
        "lonely":   "You're not alone — I'm right here. Reaching out to someone you trust helps a lot. [STICKER:hug]",
        "bored":    "Boredom is creativity in disguise! Want a fun fact, a quiz, or a coding challenge? Just ask! [STICKER:bored]",
        "angry":    "Take a moment. Step away, breathe, then decide. Your calmness is your superpower. [STICKER:calm]",
        "happy":    "That energy is contagious! Ride that wave — what do you want to accomplish today? [STICKER:happy]",
    }
    return responses.get(mood, "I see you. What can I help you with?")

# ── Entertainment ─────────────────────────────────────────────────────────────
def entertainment_command(query: str) -> str:
    q = query.lower()
    if "riddle"      in q: return _ai("Give me one clever riddle. State it first, then reveal the answer.", max_tok=120) + " [STICKER:think]"
    if "trivia" in q or "quiz" in q: return _ai("Give me one fun trivia question with 4 options A/B/C/D. Reveal the answer at the end.", max_tok=150) + " [STICKER:think]"
    if "fun fact" in q or "random fact" in q: return _ai("Give me one surprising mind-blowing fact in 2 sentences.", max_tok=100) + " [STICKER:think]"
    if "truth or dare" in q: return _ai("Give me one fun truth or dare prompt.", max_tok=80)
    if "would you rather" in q: return _ai("Give me a creative 'Would you rather' dilemma in 1-2 sentences.", max_tok=80)
    return _ai("Give me a fun brain teaser or challenge in under 60 words.", max_tok=100) + " [STICKER:bored]"

# ── Code help / math ──────────────────────────────────────────────────────────
def code_help_command(query: str) -> str:
    return _ai(query, extra_sys="You are an expert programmer. Provide clean working code with brief explanation. Use code blocks.", smart=True, max_tok=500)

def math_command(query: str) -> str:
    expr = re.sub(r"(?:calculate|compute|what is|what's|solve|evaluate)\s*", "", query, flags=re.I).strip()
    if re.match(r"^[\d\s\+\-\*\/\.\(\)\%\^]+$", expr.replace("**","^")):
        try:
            result = eval(expr.replace("^","**"), {"__builtins__": {}})
            return f"{expr} = {result}"
        except Exception: pass
    return _ai(f"Calculate or answer: {query}", max_tok=100)

# ── Planning / focus / suggestions ────────────────────────────────────────────
def _plan_my_day() -> str:
    tasks = load_tasks()
    ts = ", ".join(tasks) if tasks else "no specific tasks"
    h  = datetime.datetime.now().hour
    tod = "morning" if h < 12 else "afternoon" if h < 17 else "evening"
    return _ai(
        f"It's {tod}. Create a realistic time-blocked daily schedule for tasks: {ts}. "
        "Include breaks, meals, buffer time. Be specific with times.",
        smart=True, max_tok=350,
    )

def _focus_toggle() -> str:
    global focus_mode_active
    focus_mode_active = not focus_mode_active
    if focus_mode_active:
        notifications.clear()
        return "Focus mode on. Notifications paused. 25-min Pomodoro started. Stay in the zone! [STICKER:focus]"
    return "Focus mode off. Great session! Hydrate and keep going. [STICKER:happy]"

def _break_mode() -> str:
    options = [
        "Stand up, stretch your neck and shoulders for 2 minutes, then do 10 jumping jacks. [STICKER:relax]",
        "Get a glass of water. Look out a window for 60 seconds — rest your eyes. [STICKER:relax]",
        "Box breathing: in 4s → hold 4s → out 4s → hold 4s. Repeat 4 times. Instant calm. [STICKER:calm]",
        "Put on one song you love, close your eyes, and just listen. Nothing else. [STICKER:happy]",
        "Take a 5-min walk outside. Even around your room counts. Movement = energy. [STICKER:relax]",
    ]
    return random.choice(options)

def _smart_suggestion() -> str:
    h = datetime.datetime.now().hour
    if 6<=h<9:    pool=["Drink water before coffee — hydration jumpstarts your metabolism.","10 min of reading before checking your phone sets a calmer tone.","Write your top 3 priorities before anything else."]
    elif 9<=h<12: pool=["Peak focus hours! Tackle your most important task now, not email.","Try the 2-minute rule: if it takes under 2 mins, do it now.","Deep work time — turn off notifications for 90 minutes."]
    elif 12<=h<14:pool=["Balanced lunch: carbs + protein keeps energy steady all afternoon.","10-min post-lunch walk improves afternoon focus by 30%.","Consider a 20-min power nap if you're dragging."]
    elif 14<=h<18:pool=["Afternoon slump? Green tea instead of coffee.","Review what you've done and update your task list.","Great time for meetings, calls, or collaborative work."]
    elif 18<=h<21:pool=["Wind down: avoid intense work 2hrs before bed for better sleep.","Journal 3 wins from today — builds positive momentum.","Light exercise now significantly improves sleep quality."]
    else:          pool=["Sleep before midnight — cortisol drops, growth hormone peaks.","Put your phone in another room for deeper sleep.","Progressive muscle relaxation: tense each muscle 10s then release."]
    return random.choice(pool)

# ── Notifications ─────────────────────────────────────────────────────────────
def _remember_notification(msg: str):
    if not msg: return
    notifications.append(msg)
    notification_history.append(msg)
    if len(notification_history) > MAX_NOTIF_HIST:
        del notification_history[:-MAX_NOTIF_HIST]

def _summarize_notifications() -> str:
    recent = [x for x in notification_history[-5:] if x]
    if not recent: return "No recent notifications yet."
    return _ai("Briefly summarize these notifications in 2 sentences:\n• " + "\n• ".join(recent), max_tok=100)

def summarize_context_command() -> str:
    if not last_context_text.strip():
        return "Nothing to summarize yet. Try 'read my screen' first, then ask me to summarize."
    return _ai(
        "Summarize the following in 5 bullet points. Focus on key info, skip noise:\n\n" + last_context_text[:3000],
        smart=True, max_tok=300,
    )

# ── Help ──────────────────────────────────────────────────────────────────────
def help_command() -> str:
    return (
        "**T.A.R.S-D capabilities:**\n"
        "🎙️ Voice: 'Hey Tars' wake word, continuous listening\n"
        "📱 Apps: 'open [app/website/folder]'\n"
        "🔍 Search: 'search for [anything]'\n"
        "🎵 Music: 'play [song/artist]'\n"
        "⏰ Tasks: 'add task', 'show tasks', 'set reminder'\n"
        "📝 Notes: 'take a note', 'show notes'\n"
        "🖥️ Screen: OCR, summarize, analyze screen\n"
        "📸 Camera: 'take a photo' (needs webcam)\n"
        "🎥 Record: 'start recording', 'stop recording'\n"
        "💻 System: volume, screenshot, CPU/RAM info, kill process\n"
        "🤖 AI: code help, math, trivia, mood support\n"
        "📅 Planning: 'plan my day', 'focus mode'\n"
        "Say anything naturally — I understand context!"
    )

# ── Dashboard ─────────────────────────────────────────────────────────────────
def get_dashboard_stats() -> dict:
    tasks = load_tasks()
    cpu = psutil_mod.cpu_percent(interval=0.3) if psutil_mod else 0
    ram = psutil_mod.virtual_memory().percent  if psutil_mod else 0
    return {
        "total_tasks":      len(tasks),
        "completed_tasks":  completed_tasks_count,
        "reminders_set":    reminders_set_count,
        "focus_mode":       focus_mode_active,
        "daily_reminders":  daily_reminders,
        "mood_history":     mood_history[-5:],
        "session_messages": len(session_memory) // 2,
        "cpu_usage":        round(cpu, 1),
        "ram_usage":        round(ram, 1),
        "recording_active": recording_active,
        "notes_count":      len(load_notes()),
    }

# ── Wake word (Vosk -- free, offline) ─────────────────────────────────────────
VOSK_MODEL_PATH = os.environ.get("VOSK_MODEL_PATH", "./vosk-model-small-en-us")
_vosk_wake_active = False
_vosk_thread      = None

def wakeword_status_dict() -> dict:
    return {
        "enabled":   bool(wakeword_enabled),
        "listening": bool(wakeword_listening),
        "available": bool(wakeword_engine is not None) or bool(vosk_mod and os.path.isdir(VOSK_MODEL_PATH)),
    }

def _init_vosk_wakeword():
    """Returns True if Vosk model is available."""
    if not vosk_mod: return False
    if not os.path.isdir(VOSK_MODEL_PATH):
        print(f"[Vosk] Model not found at {VOSK_MODEL_PATH}. "
              "Download from https://alphacephei.com/vosk/models (vosk-model-small-en-us)")
        return False
    return True

def _vosk_wakeword_loop():
    """
    Offline wake word loop using Vosk STT.
    Listens for 'hey tars' / 'tars' continuously.
    When triggered: says 'Yes, I am listening', listens for command, executes it.
    """
    global wakeword_listening, wakeword_enabled

    if not pyaudio_mod:
        print("[Vosk Wake] pyaudio not installed.")
        return
    if not vosk_mod:
        print("[Vosk Wake] vosk not installed.")
        return
    if not os.path.isdir(VOSK_MODEL_PATH):
        print(f"[Vosk Wake] Model missing at {VOSK_MODEL_PATH}")
        return

    import json
    vosk_mod.SetLogLevel(-1)  # suppress verbose logs

    try:
        from vosk import Model, KaldiRecognizer
        model = Model(VOSK_MODEL_PATH)
    except Exception as e:
        print(f"[Vosk Wake] Model load failed: {e}")
        return

    WAKE_PHRASES_VOSK = ["hey tars", "hey t a r s", "tars", "okay tars", "ok tars"]
    RATE = 16000

    print("[Vosk Wake] Wake word listener started. Say 'Hey Tars' to activate.")
    wakeword_listening = True

    try:
        pa   = pyaudio_mod.PyAudio()
        rec  = KaldiRecognizer(model, RATE)
        stream = pa.open(format=pyaudio_mod.paInt16, channels=1,
                         rate=RATE, input=True, frames_per_buffer=4096)
        stream.start_stream()

        while True:
            with wakeword_lock:
                if not wakeword_enabled: break

            data = stream.read(4096, exception_on_overflow=False)
            if rec.AcceptWaveform(data):
                result = json.loads(rec.Result())
                text = result.get("text", "").lower().strip()
                if not text: continue

                # Check for wake phrase
                triggered = any(phrase in text for phrase in WAKE_PHRASES_VOSK)
                if not triggered: continue

                print(f"[Vosk Wake] Triggered: '{text}'")
                speak_text("Yes, I am listening.")
                time.sleep(0.8)  # wait for TTS to start

                # Listen for the actual command
                command_text = _capture_stt_vosk(model, RATE, pa, max_seconds=8)
                if command_text:
                    print(f"[Vosk Wake] Command: '{command_text}'")
                    result_data = handle_command(command_text)
                    reply = result_data.get("reply", result_data) if isinstance(result_data, dict) else str(result_data)
                    speak_text(reply)
                else:
                    speak_text("I didn't catch that. Please try again.")

    except Exception as e:
        print(f"[Vosk Wake] Error: {e}")
    finally:
        wakeword_listening = False
        try: stream.stop_stream(); stream.close()
        except Exception: pass
        try: pa.terminate()
        except Exception: pass

def _capture_stt_vosk(model, rate, pa_instance, max_seconds=8) -> str:
    """Capture and transcribe speech using Vosk (offline)."""
    from vosk import KaldiRecognizer
    import json
    rec    = KaldiRecognizer(model, rate)
    stream = pa_instance.open(format=pyaudio_mod.paInt16, channels=1,
                               rate=rate, input=True, frames_per_buffer=4096)
    stream.start_stream()
    start  = time.time()
    text   = ""
    try:
        while time.time() - start < max_seconds:
            data = stream.read(4096, exception_on_overflow=False)
            if rec.AcceptWaveform(data):
                result = json.loads(rec.Result())
                partial = result.get("text", "").strip()
                if partial:
                    text = partial
                    break  # got a complete utterance
    except Exception as e:
        print(f"[Vosk STT] {e}")
    finally:
        try: stream.stop_stream(); stream.close()
        except Exception: pass
    # Final result
    if not text:
        fr = json.loads(rec.FinalResult())
        text = fr.get("text","").strip()
    return text

def _capture_stt_google(max_seconds=8) -> str:
    """Fallback: Google STT via speech_recognition (needs internet)."""
    if not sr_mod: return ""
    try:
        r = sr_mod.Recognizer()
        with sr_mod.Microphone() as src:
            r.adjust_for_ambient_noise(src, duration=0.4)
            audio = r.listen(src, timeout=max_seconds, phrase_time_limit=max_seconds)
        return r.recognize_google(audio)
    except Exception: return ""

# Porcupine wake word (optional, better accuracy, requires paid key)
def _init_porcupine():
    global wakeword_engine
    if wakeword_engine: return True
    if not pvporcupine: return False
    model_path = os.environ.get("WAKEWORD_MODEL_PATH","")
    if not model_path or not os.path.exists(model_path): return False
    try:
        sensitivity = float(os.environ.get("WAKEWORD_SENSITIVITY","0.6"))
        wakeword_engine = pvporcupine.create(keyword_paths=[model_path], sensitivities=[sensitivity])
        print("[Porcupine] Wake word engine ready.")
        return True
    except Exception as e:
        print(f"[Porcupine] {e}"); return False

def _porcupine_loop():
    global wakeword_listening, wakeword_engine
    if not _init_porcupine(): return
    if not pyaudio_mod: return
    try:
        pa     = pyaudio_mod.PyAudio()
        stream = pa.open(rate=wakeword_engine.sample_rate, channels=1,
                         format=pyaudio_mod.paInt16, input=True,
                         frames_per_buffer=wakeword_engine.frame_length)
        wakeword_listening = True
        while True:
            with wakeword_lock:
                if not wakeword_enabled: break
            pcm = stream.read(wakeword_engine.frame_length, exception_on_overflow=False)
            if np_mod is not None:
                import numpy as np
                pcm16 = np.frombuffer(pcm, dtype=np.int16)
                if wakeword_engine.process(pcm16) >= 0:
                    speak_text("Yes, I am listening.")
                    time.sleep(0.8)
                    cmd = _capture_stt_google(8)
                    if cmd:
                        r = handle_command(cmd)
                        speak_text(r.get("reply", r) if isinstance(r, dict) else str(r))
                    else:
                        speak_text("I didn't catch that.")
    except Exception as e:
        print(f"[Porcupine loop] {e}")
    finally:
        wakeword_listening = False
        try: stream.stop_stream(); stream.close()
        except Exception: pass
        try: pa.terminate()
        except Exception: pass

def _start_wakeword():
    global wakeword_thread
    if wakeword_thread and wakeword_thread.is_alive(): return
    # Prefer Porcupine if configured, else use Vosk (free offline)
    if _init_porcupine():
        target = _porcupine_loop
        print("[Wake] Using Porcupine wake word engine.")
    elif _init_vosk_wakeword():
        target = _vosk_wakeword_loop
        print("[Wake] Using Vosk (free offline) wake word engine.")
    else:
        print("[Wake] No wake word engine available. Using browser wake word only.")
        return
    wakeword_thread = threading.Thread(target=target, daemon=True)
    wakeword_thread.start()

# ── Screen analysis ───────────────────────────────────────────────────────────
_easyocr_reader = None
_easyocr_lock   = threading.Lock()

def _get_ocr_reader():
    global _easyocr_reader
    with _easyocr_lock:
        if _easyocr_reader is None and easyocr_mod:
            _easyocr_reader = easyocr_mod.Reader(["en"], gpu=False, verbose=False)
        return _easyocr_reader

def _decode_data_url(data_url: str) -> io.BytesIO:
    if not data_url or "," not in data_url:
        raise ValueError("Invalid or missing imageDataUrl.")
    header, b64 = data_url.split(",", 1)
    if not header.lower().startswith("data:image/"):
        raise ValueError("Unsupported image type.")
    return io.BytesIO(base64.b64decode(b64))

def _preprocess_ocr(img_bytes: bytes):
    if not cv2 or not np_mod: return None
    arr = np_mod.frombuffer(img_bytes, dtype=np_mod.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None: return None
    if min(img.shape[:2]) < 900:
        img = cv2.resize(img, None, fx=1.5, fy=1.5, interpolation=cv2.INTER_CUBIC)
    gray   = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    gray   = cv2.bilateralFilter(gray, 9, 75, 75)
    thresh = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 5)
    return cv2.cvtColor(thresh, cv2.COLOR_GRAY2BGR)

def _run_easyocr(img_bytes: bytes) -> str:
    reader = _get_ocr_reader()
    if not reader: return ""
    proc = _preprocess_ocr(img_bytes)
    results = reader.readtext(proc if proc is not None else img_bytes, detail=0, paragraph=True)
    return "\n".join(str(t).strip() for t in results if str(t).strip())

def _gpt4o_analyze(image_data_url: str, mode: str) -> dict:
    global last_context_text
    vc = get_openai_client()
    if not vc: return {"used_vision": False}
    prompts = {
        "ocr":            "Extract ALL visible text from this screenshot. Preserve structure. Return only the text.",
        "summarize":      "In 3-5 concise sentences, summarize the main content and purpose of this screen.",
        "describe":       "Describe this screenshot: what app/website is shown, visible content, and layout.",
        "analyze_actions":"Look at this screenshot and give the user a numbered list of clear specific next steps. Reference exact button names and UI elements you can see. Be actionable and brief.",
    }
    try:
        resp = vc.chat.completions.create(
            model="gpt-4o",
            messages=[{"role":"user","content":[
                {"type":"text","text":prompts.get(mode, prompts["describe"])},
                {"type":"image_url","image_url":{"url":image_data_url,"detail":"high"}},
            ]}], max_tokens=800,
        )
        result = resp.choices[0].message.content.strip()
        last_context_text = result
        return {"used_vision": True, "result": result}
    except Exception as e:
        print(f"[GPT-4o] {e}")
        return {"used_vision": False}

def _groq_analyze(ocr_text: str, mode: str) -> str:
    global last_context_text
    last_context_text = ocr_text
    if not ocr_text.strip():
        return "I couldn't detect any readable text on screen."
    if mode == "ocr":
        return ocr_text
    intent_map = {
        "summarize":      f"Summarize in 3-5 sentences:\n\n{ocr_text[:3000]}",
        "describe":       f"Describe what is visible on this screen:\n\n{ocr_text[:3000]}",
        "analyze_actions": f"Give the user step-by-step next actions based on this screen content:\n\n{ocr_text[:3000]}",
    }
    return _ai(intent_map.get(mode, intent_map["describe"]),
               extra_sys="Analyze screen content. Be brief and actionable.",
               smart=True, max_tok=400)

# ── Main command pipeline ─────────────────────────────────────────────────────
def handle_command(query: str):
    global last_context_text
    query = (query or "").strip()
    if not query: return "I didn't catch that. Please try again."

    intent = detect_intent(query)
    q = query.lower()

    if intent == "screen_analysis":
        return {"reply": "SCREEN_CAPTURE_REQUIRED", "mode": "analyze_actions"}
    if intent == "ocr":
        return {"reply": "SCREEN_CAPTURE_REQUIRED", "mode": "ocr"}
    if intent == "summarize_screen":
        return {"reply": "SCREEN_CAPTURE_REQUIRED", "mode": "summarize"}
    if intent == "summarize_context":
        return summarize_context_command()
    if intent == "camera":
        return camera_command(query)
    if intent == "start_recording":
        return start_recording_command()
    if intent == "stop_recording":
        return stop_recording_command()
    if intent == "system_info":
        return system_info_command(query)
    if intent == "clipboard":
        return clipboard_command(query)
    if intent == "notification_summary":
        return _summarize_notifications()
    if intent == "file_management":
        return file_management_command(query)
    if intent == "open_app":
        r = open_app_command(query)
        if r: return r
    if intent == "web_search":
        return web_search_command(query)
    if intent == "play_music":
        return play_music_command(query)
    if intent == "time_date":
        return time_date_command(query)
    if intent == "weather":
        return weather_command(query)
    if intent == "system_control":
        return system_control_command(query)
    if intent == "task_reminder":
        return task_reminder_command(query)
    if intent == "notes":
        return notes_command(query)
    if intent == "plan_day":
        return _plan_my_day()
    if intent == "focus_break":
        return _break_mode() if any(w in q for w in ["break","take a break","need a break"]) else _focus_toggle()
    if intent == "entertainment":
        return entertainment_command(query)
    if intent == "code_help":
        return code_help_command(query)
    if intent == "math":
        return math_command(query)
    if intent == "mood":
        mood = detect_mood(q)
        if mood: return mood_response(mood)
    if intent == "suggestion":
        return _smart_suggestion()
    if intent == "dashboard":
        s = get_dashboard_stats()
        return f"DASHBOARD:{s['total_tasks']}:{s['completed_tasks']}:{s['reminders_set']}:{s['focus_mode']}"
    if intent == "clear_chat":
        session_memory.clear()
        return "Conversation cleared. Fresh start! [STICKER:happy]"
    if intent == "help":
        return help_command()

    # Bare domain
    dm = re.search(r"\b([\w.-]+\.(com|org|net|io|dev|ai|co|in|uk|us))\b", q)
    if dm:
        url = "https://" + dm.group(1)
        webbrowser.open(url)
        return f"Opening {url}."

    # Mood check
    mood = detect_mood(q)
    if mood and mood != "happy":
        return mood_response(mood)

    # General AI
    return _ai(query, smart=("explain" in q or "how does" in q or "what is" in q or len(query) > 80))

# ── Flask routes ──────────────────────────────────────────────────────────────
@app.route("/")
def index():
    fe = os.environ.get("FRONTEND_URL","http://127.0.0.1:3000").rstrip("/")
    return f"""<!doctype html><html><head><meta charset="utf-8"/><title>T.A.R.S-D</title>
<style>body{{font-family:system-ui,sans-serif;background:#080e1a;color:#e2e8f0;
display:grid;place-items:center;min-height:100vh;margin:0}}
.c{{max-width:700px;margin:24px;padding:32px;border-radius:20px;
background:rgba(15,23,42,.95);border:1px solid rgba(99,179,237,.2)}}
h1{{margin:0 0 12px;font-size:1.6rem;color:#7dd3fc}}
p,li{{color:#94a3b8;line-height:1.7}}code{{background:rgba(255,255,255,.08);
padding:2px 8px;border-radius:5px}}a{{color:#7dd3fc}}
.badge{{display:inline-block;padding:2px 10px;border-radius:12px;font-size:.75rem;
margin:2px;background:rgba(79,172,254,.15);border:1px solid rgba(79,172,254,.3);color:#7dd3fc}}
</style></head><body><div class="c">
<h1>🤖 T.A.R.S-D Backend Running</h1>
<p>Frontend: <a href="{fe}">{fe}</a></p>
<p><strong>Active:</strong><br>
<span class="badge">STT (Vosk/Google)</span><span class="badge">TTS</span>
<span class="badge">OCR (EasyOCR)</span><span class="badge">GPT-4o Vision</span>
<span class="badge">Camera (OpenCV)</span><span class="badge">Recording (mss)</span>
<span class="badge">File Management</span><span class="badge">System Control</span>
<span class="badge">Tasks & Notes</span><span class="badge">Wake Word</span>
<span class="badge">Groq AI</span>
</p>
<p>Backend: <code>python app.py</code> &nbsp;|&nbsp; Frontend: <code>npm run dev</code></p>
</div></body></html>"""

@app.route("/api/command", methods=["POST"])
def command():
    data  = request.get_json(silent=True) or {}
    query = str(data.get("query") or data.get("message") or "").strip()
    if not query: return jsonify({"reply":"I didn't catch that."})
    try:
        result = handle_command(query)
        return jsonify(result if isinstance(result, dict) else {"reply": result})
    except Exception as e:
        print(f"[command] {traceback.format_exc()}")
        return jsonify({"reply": f"Something went wrong: {e}"}), 500

@app.route("/api/wake_toggle", methods=["POST"])
def wake_toggle():
    global wakeword_enabled
    data    = request.get_json(silent=True) or {}
    enabled = data.get("enabled")
    with wakeword_lock:
        wakeword_enabled = (not wakeword_enabled) if enabled is None else bool(enabled)
    return jsonify({"status":"ok", **wakeword_status_dict()})

@app.route("/api/wake_status", methods=["GET"])
def wake_status_api():
    return jsonify(wakeword_status_dict())

@app.route("/api/notifications", methods=["GET"])
@app.route("/get_notifications", methods=["GET"])
def get_notifications():
    global notifications
    if focus_mode_active: return jsonify({"notifications":[]})
    cur = notifications.copy(); notifications.clear()
    return jsonify({"notifications": cur})

@app.route("/notify", methods=["POST"])
def notify():
    msg = (request.get_json(silent=True) or {}).get("message","")
    if msg: _remember_notification(msg)
    return jsonify({"status":"ok"})

@app.route("/api/dashboard", methods=["GET"])
def dashboard_api():
    return jsonify(get_dashboard_stats())

@app.route("/api/screen/analyze", methods=["POST"])
def screen_analyze():
    global last_context_text
    payload        = request.get_json(silent=True) or {}
    image_data_url = payload.get("imageDataUrl","")
    mode           = str(payload.get("mode","ocr")).strip().lower()
    try:
        img_bytes = _decode_data_url(image_data_url).getvalue()
        vision    = _gpt4o_analyze(image_data_url, mode)
        if vision.get("used_vision"):
            return jsonify({"mode":mode,"ocrText":"","resultText":vision["result"],"engine":"gpt-4o"})
        ocr  = _run_easyocr(img_bytes) if easyocr_mod else ""
        if ocr: last_context_text = ocr
        result = _groq_analyze(ocr, mode)
        return jsonify({"mode":mode,"ocrText":ocr if mode=="ocr" else "","resultText":result,"engine":"easyocr+groq"})
    except Exception as e:
        print(f"[screen_analyze] {traceback.format_exc()}")
        return jsonify({"error":str(e),"mode":mode}), 400

@app.route("/api/camera/capture", methods=["POST"])
def camera_capture():
    return jsonify({"reply": camera_command("take a photo")})

@app.route("/api/recording/start", methods=["POST"])
def recording_start():
    return jsonify({"reply": start_recording_command()})

@app.route("/api/recording/stop", methods=["POST"])
def recording_stop():
    return jsonify({"reply": stop_recording_command()})

@app.route("/api/system/info", methods=["GET"])
def system_info_route():
    return jsonify({"reply": system_info_command("system info"), "stats": get_dashboard_stats()})

@app.route("/api/tts", methods=["POST"])
def tts_api():
    text = (request.get_json(silent=True) or {}).get("text","")
    if text: speak_text(text); return jsonify({"status":"speaking"})
    return jsonify({"status":"no text"}), 400

@app.route("/api/stt", methods=["POST"])
def stt_api():
    """Server-side STT using Vosk (offline) or Google (fallback)."""
    if vosk_mod and os.path.isdir(VOSK_MODEL_PATH):
        # Use Vosk inline (simpler path without separate recording stream)
        transcript = _capture_stt_google(8)   # still Google for one-shot API call
    elif sr_mod:
        transcript = _capture_stt_google(8)
    else:
        return jsonify({"reply":"STT unavailable on server.","transcript":""})
    if not transcript:
        return jsonify({"reply":"No speech detected.","transcript":""})
    result = handle_command(transcript)
    if isinstance(result, dict):
        return jsonify({"transcript": transcript, **result})
    return jsonify({"transcript": transcript, "reply": result})

@app.route("/api/notes", methods=["GET"])
def notes_api():
    return jsonify({"notes": load_notes()})

@app.route("/api/tasks", methods=["GET"])
def tasks_api():
    return jsonify({"tasks": load_tasks()})

@app.route("/api/clear_memory", methods=["POST"])
def clear_memory():
    session_memory.clear()
    return jsonify({"status":"ok","message":"Memory cleared."})

# ── Startup ───────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    if os.environ.get("ENABLE_BACKEND_WAKEWORD","true").lower() == "true":
        _start_wakeword()

    port = int(os.environ.get("BACKEND_PORT","5000"))
    print("="*52)
    print("  T.A.R.S-D  --  Multi-Modal Agentic AI Assistant")
    print(f"  Backend : http://127.0.0.1:{port}")
    print(f"  Groq AI : {'Ready' if groq_client else 'No key -- set GROQ_API_KEY'}")
    print(f"  TTS     : {'ElevenLabs' if elevenlabs_client else 'pyttsx3' if TTS_AVAILABLE else 'Unavailable'}")
    print(f"  Camera  : {'OpenCV ready' if cv2 else 'pip install opencv-python'}")
    print(f"  psutil  : {'Ready' if psutil_mod else 'pip install psutil'}")
    print(f"  Vosk    : {'Ready -- offline wake word' if vosk_mod and os.path.isdir(VOSK_MODEL_PATH) else 'Optional -- see README'}")
    print("="*52)
    app.run(host="0.0.0.0", port=port, debug=False, threaded=True)