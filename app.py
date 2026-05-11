from flask import Flask, request, jsonify
import os

import base64
import io
# ── API clients ──────────────────────────────────────────────────────────────
# Groq  → fast chat / command routing
# OpenAI → GPT-4o vision (screen analysis) + fallback chat
# ElevenLabs → high-quality TTS
# Google → (reserved for future Gemini / Speech-to-Text use)

import datetime
import random
import pickle
import threading
import re
import subprocess
import webbrowser
from urllib.parse import quote_plus
from dotenv import load_dotenv

from open_docs_utils import open_document_by_keywords
from agentic_router_utils import action_parser
from file_agent_utils import (
    find_file_by_name,
    open_file,
    delete_path,
    move_path,
    rename_path,
)

from groq import Groq

# Optional imports with graceful fallback
try:
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume
    from comtypes import CLSCTX_ALL
    AUDIO_AVAILABLE = True
except ImportError:
    AUDIO_AVAILABLE = False

try:
    import pyttsx3
    tts_engine = pyttsx3.init()
    TTS_AVAILABLE = True
except Exception:
    TTS_AVAILABLE = False
    tts_engine = None

try:
    import pygame
    PYGAME_AVAILABLE = True
except ImportError:
    PYGAME_AVAILABLE = False

try:
    import speech_recognition as sr
    SR_AVAILABLE = True
except ImportError:
    SR_AVAILABLE = False

try:
    import pvporcupine
    PORCUPINE_AVAILABLE = True
except Exception:
    PORCUPINE_AVAILABLE = False

# Initialize Flask
app = Flask(__name__)

try:
    from flask_cors import CORS
    CORS(app)
except ImportError:
    print('[CORS] flask-cors not installed; frontend may fail for cross-origin requests.')



# Wakeword / command loop state
wakeword_enabled = True
wakeword_listening = False
wakeword_engine = None
wakeword_thread = None
wakeword_lock = threading.Lock()


def wakeword_status():
    return {
        "enabled": bool(wakeword_enabled),
        "listening": bool(wakeword_listening),
        "available": bool(wakeword_engine is not None),
    }


def _init_wakeword_engine():
    """Initialize Porcupine engine."""
    global wakeword_engine
    if wakeword_engine is not None:
        return True

    model_path = os.environ.get("WAKEWORD_MODEL_PATH")
    if not model_path:
        print("[Wakeword] WAKEWORD_MODEL_PATH not set. Wakeword disabled.")
        return False

    model_path = os.path.abspath(model_path)

    try:
        sensitivity = float(os.environ.get("WAKEWORD_SENSITIVITY", "0.6"))
        wakeword_engine = pvporcupine.create(
            keyword_paths=[model_path],
            sensitivities=[sensitivity],
        )
        print("[Wakeword] Engine initialized.")
        return True
    except Exception as e:
        print(f"[Wakeword] Failed to initialize engine: {e}")
        wakeword_engine = None
        return False


def _capture_command_audio_to_text(max_seconds=10):
    """Capture command audio after wakeword then run STT."""
    if not SR_AVAILABLE:
        return ""
    try:
        recognizer = sr.Recognizer()
        with sr.Microphone() as source:
            recognizer.adjust_for_ambient_noise(source, duration=0.5)
            audio = recognizer.listen(source, timeout=max_seconds)
        return recognizer.recognize_google(audio)
    except sr.WaitTimeoutError:
        print("[STT] No speech detected")
        return ""
    except sr.UnknownValueError:
        print("[STT] Could not understand audio")
        return ""
    except Exception as e:
        print(f"[STT] Error: {e}")
        return ""


def _wakeword_loop():
    global wakeword_listening, wakeword_enabled, wakeword_engine
    if not PORCUPINE_AVAILABLE:
        print("[Wakeword] pvporcupine not available.")
        return
    if not SR_AVAILABLE:
        print("[Wakeword] speech_recognition not available.")
        return

    if not _init_wakeword_engine():
        return

    try:
        import pyaudio
        pa = pyaudio.PyAudio()
    except Exception as e:
        print(f"[Wakeword] PyAudio not available: {e}")
        return

    stream = None
    try:
        sample_rate = wakeword_engine.sample_rate
        frame_length = wakeword_engine.frame_length

        stream = pa.open(
            rate=sample_rate,
            channels=1,
            format=pyaudio.paInt16,
            input=True,
            frames_per_buffer=frame_length,
        )

        wakeword_listening = True
        print("[Wakeword] Listening for wakeword...")

        while True:
            with wakeword_lock:
                if not wakeword_enabled:
                    break

            try:
                pcm = stream.read(frame_length, exception_on_overflow=False)
            except Exception as e:
                print(f"[Wakeword] Audio read error: {e}")
                break

            import numpy as np
            pcm16 = np.frombuffer(pcm, dtype=np.int16)

            result = wakeword_engine.process(pcm16)

            if result >= 0:
                with wakeword_lock:
                    if not wakeword_enabled:
                        break
                    wakeword_enabled = False

                wakeword_listening = False
                print("[Wakeword] Triggered!")

                try:
                    speak_text("Yes?")
                except Exception as e:
                    print(f"[Wakeword] Speak error: {e}")

                try:
                    command_text = _capture_command_audio_to_text(max_seconds=8)
                    if command_text:
                        print(f"[Wakeword] Command transcript: {command_text}")
                        reply = executeCommand(command_text)
                        if isinstance(reply, dict):
                            reply_text = reply.get("reply", "I got your command")
                        else:
                            reply_text = str(reply)
                        speak_text(reply_text)
                    else:
                        speak_text("I didn't catch that.")
                except Exception as e:
                    print(f"[Wakeword] Command processing error: {e}")
                    speak_text("Voice command failed.")

                with wakeword_lock:
                    wakeword_enabled = True
                    _init_wakeword_engine()
                wakeword_listening = True
                print("[Wakeword] Listening again...")

    except Exception as e:
        print(f"[Wakeword] Loop error: {e}")
    finally:
        wakeword_listening = False
        try:
            if stream:
                stream.stop_stream()
                stream.close()
        except Exception:
            pass
        try:
            pa.terminate()
        except Exception:
            pass


# Load Groq
load_dotenv()
GROQ_API_KEY = os.environ.get("GROQ_API_KEY")
client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

# ── OpenAI (GPT-4o vision + fallback chat) ───────────────────────────────────
try:
    from openai import OpenAI as _OpenAI
    _OPENAI_KEY = os.environ.get("OPENAI_API_KEY")
    openai_client = _OpenAI(api_key=_OPENAI_KEY) if _OPENAI_KEY else None
    if openai_client:
        print("[OpenAI] Client initialized (GPT-4o vision ready).")
    else:
        print("[OpenAI] OPENAI_API_KEY not set — vision will fall back to OCR+Groq.")
except ImportError:
    openai_client = None
    print("[OpenAI] openai package not installed — pip install openai")

# ── ElevenLabs (high-quality TTS) ────────────────────────────────────────────
try:
    from elevenlabs.client import ElevenLabs as _ElevenLabs
    _ELEVEN_KEY = os.environ.get("ELEVENLAB_API_KEY")
    elevenlabs_client = _ElevenLabs(api_key=_ELEVEN_KEY) if _ELEVEN_KEY else None
    ELEVENLABS_VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL")  # "Bella" default
    if elevenlabs_client:
        print("[ElevenLabs] Client initialized (premium TTS ready).")
    else:
        print("[ElevenLabs] ELEVENLAB_API_KEY not set — TTS falls back to pyttsx3.")
except ImportError:
    elevenlabs_client = None
    ELEVENLABS_VOICE_ID = None
    print("[ElevenLabs] elevenlabs package not installed — pip install elevenlabs")

chat_history = []
TASKS_FILE = "tasks.pkl"

# New globals
notifications = []
notification_history = []
session_memory = []
focus_mode_active = False
completed_tasks_count = 0
reminders_set_count = 0
daily_reminders = []
mood_history = []

MAX_NOTIFICATION_HISTORY = 50
COMMON_DOCUMENT_EXTENSIONS = [
    ".doc", ".docx", ".pdf", ".txt", ".md", ".rtf",
    ".xls", ".xlsx", ".csv", ".ppt", ".pptx", ".json", ".py",
]
APP_ALIASES = {
    "notepad": ["notepad", "notepad app", "notes"],
    "calculator": ["calculator", "calc"],
    "paint": ["paint", "mspaint"],
    "file explorer": ["file explorer", "explorer"],
    "command prompt": ["command prompt", "cmd"],
    "powershell": ["powershell", "terminal"],
    "task manager": ["task manager"],
    "snipping tool": ["snipping tool", "snip"],
    "settings": ["settings", "windows settings"],
    "camera": ["camera", "camera app"],
}
APP_LAUNCH_TARGETS = {
    "notepad": ["notepad.exe"],
    "calculator": ["calc.exe"],
    "paint": ["mspaint.exe"],
    "file explorer": ["explorer.exe"],
    "command prompt": ["cmd.exe"],
    "powershell": ["powershell.exe"],
    "task manager": ["taskmgr.exe"],
    "snipping tool": ["snippingtool.exe"],
    "settings": "ms-settings:",
    "camera": "microsoft.windows.camera:",
}
WEBSITE_ALIASES = {
    "google": "https://www.google.com",
    "youtube": "https://www.youtube.com",
    "gmail": "https://mail.google.com",
    "github": "https://github.com",
    "linkedin": "https://www.linkedin.com",
    "whatsapp": "https://web.whatsapp.com",
    "instagram": "https://www.instagram.com",
    "facebook": "https://www.facebook.com",
    "x": "https://x.com",
    "twitter": "https://x.com",
    "chatgpt": "https://chatgpt.com",
}


def _remember_notification(message: str):
    if not message:
        return
    notifications.append(message)
    notification_history.append(message)
    if len(notification_history) > MAX_NOTIFICATION_HISTORY:
        del notification_history[:-MAX_NOTIFICATION_HISTORY]


def _tokenize_keywords(text: str):
    stop_words = {
        "open", "launch", "start", "the", "a", "an", "my", "please",
        "word", "doc", "document", "file", "pdf", "folder", "app", "application",
    }
    tokens = re.split(r"[^a-z0-9]+", (text or "").lower())
    return [token for token in tokens if token and token not in stop_words]


def _local_text_summary(text: str, max_lines: int = 5):
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    if not lines:
        return "No readable text detected."
    preview = lines[:max_lines]
    if len(lines) > max_lines:
        preview.append(f"...and {len(lines) - max_lines} more lines.")
    return "\n".join(f"- {line}" for line in preview)


def _fallback_assistant_reply(query: str):
    q = (query or "").strip()
    if not q:
        return "I didn't catch that."
    return (
        "I can help with desktop actions, files, reminders, OCR, screen analysis, "
        "and conversational assistance. Try a direct command like "
        "'open notepad', 'show tasks', or 'analyze my screen'."
    )


def _open_with_shell(target: str):
    try:
        os.startfile(target)
        return True, None
    except Exception as exc:
        return False, exc


def _launch_process(command):
    try:
        subprocess.Popen(command)
        return True, None
    except Exception as exc:
        return False, exc


def _open_known_website(target: str):
    cleaned = (target or "").strip().lower()
    if cleaned in WEBSITE_ALIASES:
        url = WEBSITE_ALIASES[cleaned]
        webbrowser.open(url)
        return f"Opening {cleaned} in your browser."

    if cleaned.startswith(("http://", "https://")):
        webbrowser.open(cleaned)
        return f"Opening {cleaned} in your browser."

    if "." in cleaned and " " not in cleaned:
        url = cleaned if cleaned.startswith(("http://", "https://")) else f"https://{cleaned}"
        webbrowser.open(url)
        return f"Opening {url} in your browser."

    return None


def _open_known_application(target: str):
    cleaned = re.sub(r"\b(the|app|application|program)\b", "", (target or "").lower()).strip()
    for app_name, aliases in APP_ALIASES.items():
        if cleaned in aliases or any(alias in cleaned for alias in aliases):
            launch_target = APP_LAUNCH_TARGETS[app_name]
            if isinstance(launch_target, str):
                ok, err = _open_with_shell(launch_target)
            else:
                ok, err = _launch_process(launch_target)
            if ok:
                return f"Opening {app_name}."
            return f"I found {app_name}, but couldn't launch it: {err}"
    return None


def _open_common_location(target: str):
    cleaned = re.sub(r"\bthe\b", "", (target or "").lower()).strip()
    location_map = {
        "project": os.getcwd(),
        "project folder": os.getcwd(),
        "workspace": os.getcwd(),
        "downloads": os.path.join(os.path.expanduser("~"), "Downloads"),
        "documents": os.path.join(os.path.expanduser("~"), "Documents"),
        "desktop": os.path.join(os.path.expanduser("~"), "Desktop"),
    }
    location = location_map.get(cleaned)
    if location and os.path.exists(location):
        ok, err = _open_with_shell(location)
        if ok:
            return f"Opening {cleaned}."
        return f"I found {cleaned}, but couldn't open it: {err}"
    return None


def _open_local_resource(target: str):
    target = (target or "").strip()
    if not target:
        return "Tell me what you want me to open."

    location_result = _open_common_location(target)
    if location_result:
        return location_result

    app_result = _open_known_application(target)
    if app_result:
        return app_result

    website_result = _open_known_website(target)
    if website_result:
        return website_result

    exact_match = find_file_by_name(target, extensions=COMMON_DOCUMENT_EXTENSIONS)
    if exact_match:
        return open_file(exact_match)

    keywords = _tokenize_keywords(target)
    if keywords:
        document_result = open_document_by_keywords(
            keywords,
            extensions=COMMON_DOCUMENT_EXTENSIONS,
        )
        if not document_result.lower().startswith("couldn't find"):
            return document_result

        fuzzy_target = " ".join(keywords)
        fuzzy_match = find_file_by_name(fuzzy_target, extensions=COMMON_DOCUMENT_EXTENSIONS)
        if fuzzy_match:
            return open_file(fuzzy_match)

    return (
        f"I couldn't find '{target}'. Try a more specific file name, app name, or website."
    )


def _resolve_destination_directory(destination: str):
    destination = (destination or "").strip()
    if not destination:
        return None

    lower = destination.lower()
    common_destinations = {
        "project": os.getcwd(),
        "project folder": os.getcwd(),
        "workspace": os.getcwd(),
        "documents": os.path.join(os.path.expanduser("~"), "Documents"),
        "downloads": os.path.join(os.path.expanduser("~"), "Downloads"),
        "desktop": os.path.join(os.path.expanduser("~"), "Desktop"),
    }
    if lower in common_destinations:
        return common_destinations[lower]

    if os.path.isdir(destination):
        return destination

    candidate = os.path.join(os.getcwd(), destination)
    if os.path.isdir(candidate):
        return candidate

    return candidate


def _handle_file_management(query: str):
    rename_match = re.search(
        r"rename\s+(?:the\s+)?(?:file|document|folder)?\s*(.+?)\s+to\s+(.+)$",
        query,
        re.IGNORECASE,
    )
    if rename_match:
        source_name = rename_match.group(1).strip()
        new_name = rename_match.group(2).strip()
        source_path = find_file_by_name(source_name, extensions=COMMON_DOCUMENT_EXTENSIONS) or source_name
        return rename_path(source_path, new_name)

    move_match = re.search(
        r"move\s+(?:the\s+)?(?:file|document|folder)?\s*(.+?)\s+to\s+(.+)$",
        query,
        re.IGNORECASE,
    )
    if move_match:
        source_name = move_match.group(1).strip()
        destination = move_match.group(2).strip()
        source_path = find_file_by_name(source_name, extensions=COMMON_DOCUMENT_EXTENSIONS) or source_name
        if not os.path.exists(source_path):
            return "I couldn't find the source file to move."
        destination_dir = _resolve_destination_directory(destination)
        destination_path = os.path.join(destination_dir, os.path.basename(source_path))
        return move_path(source_path, destination_path)

    delete_match = re.search(
        r"(?:delete|remove)\s+(?:the\s+)?(?:file|document|folder)?\s*(.+)$",
        query,
        re.IGNORECASE,
    )
    if delete_match and "remove task" not in query.lower():
        target_name = delete_match.group(1).strip()
        target_path = find_file_by_name(target_name, extensions=COMMON_DOCUMENT_EXTENSIONS) or target_name
        return delete_path(target_path)

    return None


def _handle_search_command(query_stripped: str):
    search_match = re.search(
        r"(?:search|google|look up)\s+(?:the web\s+)?for\s+(.+)$",
        query_stripped,
        re.IGNORECASE,
    )
    if not search_match:
        return None
    search_term = search_match.group(1).strip()
    if not search_term:
        return "Tell me what you'd like me to search for."
    search_url = f"https://www.google.com/search?q={quote_plus(search_term)}"
    webbrowser.open(search_url)
    return f"Searching the web for {search_term}."


def _handle_power_command(query_stripped: str):
    command_map = {
        "lock laptop": (["rundll32.exe", "user32.dll,LockWorkStation"], "Locking your computer."),
        "lock computer": (["rundll32.exe", "user32.dll,LockWorkStation"], "Locking your computer."),
        "restart laptop": (["shutdown", "/r", "/t", "0"], "Restarting your computer."),
        "restart computer": (["shutdown", "/r", "/t", "0"], "Restarting your computer."),
        "shutdown laptop": (["shutdown", "/s", "/t", "0"], "Shutting down your computer."),
        "shutdown computer": (["shutdown", "/s", "/t", "0"], "Shutting down your computer."),
    }
    for trigger, (command, message) in command_map.items():
        if trigger in query_stripped:
            ok, err = _launch_process(command)
            if ok:
                return message
            return f"I couldn't run that system command: {err}"
    return None


def _summarize_notifications():
    recent = [item for item in notification_history[-5:] if item]
    if not recent:
        return "No recent notifications yet."
    if client is not None:
        prompt = (
            "Summarize these recent T.A.R.S-D notifications in 2 short sentences "
            "with the most recent first:\n- " + "\n- ".join(recent)
        )
        return chat_with_gpt(prompt)
    return (
        f"You have {len(recent)} recent notification(s). "
        f"Latest: {recent[-1]} "
        f"Earlier: {' | '.join(recent[:-1]) if len(recent) > 1 else 'none'}"
    )


def chat_with_gpt(query, system_prompt=None):
    global chat_history, session_memory
    if client is None:
        return _fallback_assistant_reply(query)
    try:
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})

        if session_memory:
            messages.extend(session_memory[-10:])

        chat_history.append({"role": "user", "content": query})
        messages.append({"role": "user", "content": query})

        response = client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=messages,
            temperature=0.7,
            max_tokens=256,
            top_p=1,
            frequency_penalty=0,
            presence_penalty=0,
        )
        reply = response.choices[0].message.content.strip()
        chat_history.append({"role": "assistant", "content": reply})

        session_memory.append({"role": "user", "content": query})
        session_memory.append({"role": "assistant", "content": reply})
        if len(session_memory) > 10:
            session_memory = session_memory[-10:]

        return reply
    except Exception as e:
        print(f"Error in chat_with_gpt: {e}")
        return "Sorry, I encountered an error while processing your request."


def load_tasks():
    try:
        with open(TASKS_FILE, "rb") as file:
            return pickle.load(file)
    except (FileNotFoundError, EOFError):
        return []


def save_tasks(tasks):
    with open(TASKS_FILE, "wb") as file:
        pickle.dump(tasks, file)


def add_task(task):
    tasks = load_tasks()
    tasks.append(task)
    save_tasks(tasks)
    return f"Task added: {task}"


def show_tasks():
    tasks = load_tasks()
    if not tasks:
        return "TASKS_EMPTY: Your to-do list is empty."
    resp = "TASKS_LIST:"
    for i, task in enumerate(tasks, start=1):
        resp += f"{i}. {task}|"
    return resp


def remove_task(task_number):
    global completed_tasks_count
    tasks = load_tasks()
    try:
        removed_task = tasks.pop(task_number - 1)
        save_tasks(tasks)
        completed_tasks_count += 1
        return f"Task removed: {removed_task}"
    except IndexError:
        return "Invalid task number."


def set_reminder(task, time):
    global reminders_set_count
    reminders_set_count += 1
    current_time = datetime.datetime.now()
    reminder_time = current_time + datetime.timedelta(minutes=time)

    def reminder():
        import time as t
        while True:
            if datetime.datetime.now() >= reminder_time:
                msg = f"⏰ REMINDER: {task}"
                _remember_notification(msg)
                print(f"*** REMINDER TRIGGERED: {task} ***")
                if TTS_AVAILABLE and tts_engine:
                    try:
                        tts_engine.say(f"Reminder: {task}")
                        tts_engine.runAndWait()
                    except Exception:
                        pass
                try:
                    import winsound
                    for _ in range(5):
                        winsound.Beep(1000, 500)
                except Exception:
                    pass
                break
            t.sleep(1)

    threading.Thread(target=reminder, daemon=True).start()
    return f"Alarm set for: {task} in {time} minutes."


def set_volume(delta):
    if not AUDIO_AVAILABLE:
        return "Volume control not available on this system."
    try:
        devices = AudioUtilities.GetSpeakers()
        interface = devices.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
        volume = interface.QueryInterface(IAudioEndpointVolume)
        current_volume = volume.GetMasterVolumeLevelScalar()
        new_volume = max(0.0, min(1.0, current_volume + delta))
        volume.SetMasterVolumeLevelScalar(new_volume, None)
        return f"Volume set to {new_volume * 100:.0f}%"
    except Exception as e:
        return f"Could not change volume: {e}"


def speak_text(text):
    """Non-blocking TTS: ElevenLabs (premium) → pyttsx3 fallback."""
    if not text:
        return

    # ── ElevenLabs (high-quality, streamed) ───────────────────────────────────
    if elevenlabs_client is not None:
        def _speak_eleven():
            try:
                audio_stream = elevenlabs_client.text_to_speech.convert(
                    voice_id=ELEVENLABS_VOICE_ID,
                    text=text,
                    model_id="eleven_turbo_v2",
                    output_format="mp3_44100_128",
                )
                audio_bytes = b"".join(audio_stream)
                if not PYGAME_AVAILABLE:
                    print("[ElevenLabs TTS] pygame not available, skipping playback")
                    return
                if not pygame.mixer.get_init():
                    pygame.mixer.init(frequency=44100)
                sound = pygame.mixer.Sound(io.BytesIO(audio_bytes))
                sound.play()
                while pygame.mixer.get_busy():
                    import time
                    time.sleep(0.05)
            except Exception as e:
                print(f"[ElevenLabs TTS] Error: {e}")
                # Fallback to pyttsx3 if ElevenLabs fails
                if TTS_AVAILABLE and tts_engine:
                    try:
                        tts_engine.say(text)
                        tts_engine.runAndWait()
                    except Exception as tts_err:
                        print(f"[pyttsx3 TTS] Error: {tts_err}")

        threading.Thread(target=_speak_eleven, daemon=True).start()
        return

    # ── pyttsx3 fallback ──────────────────────────────────────────────────────
    if TTS_AVAILABLE and tts_engine:
        def _speak():
            try:
                tts_engine.say(text)
                tts_engine.runAndWait()
            except Exception as e:
                print(f"[pyttsx3 TTS] Error: {e}")

        threading.Thread(target=_speak, daemon=True).start()
def set_daily_reminder(task, hour, minute):
    global reminders_set_count
    reminders_set_count += 1

    def _run():
        import time as t
        while True:
            now = datetime.datetime.now()
            if now.hour == hour and now.minute == minute and now.second < 5:
                msg = f"📅 DAILY REMINDER: {task}"
                _remember_notification(msg)
                speak_text(f"Daily reminder: {task}")
                t.sleep(60)
            t.sleep(4)

    daily_reminders.append({"task": task, "time": f"{hour:02d}:{minute:02d}"})
    threading.Thread(target=_run, daemon=True).start()
    return f"Daily reminder set for {task} at {hour:02d}:{minute:02d} every day."


def get_bored_response():
    prompt = (
        "The user is bored. Give them ONE of these randomly: a fun fact, "
        "a creative micro-challenge (under 5 minutes), a philosophical 1-liner, "
        "or a silly would-you-rather. Keep it under 60 words and make it engaging."
    )
    return chat_with_gpt(prompt) + " [STICKER:bored]"


def get_riddle():
    return chat_with_gpt("Give me one short clever riddle with the answer at the end in parentheses.")


def get_quiz():
    return chat_with_gpt("Ask me one fun trivia question on any topic. Give 4 options A/B/C/D and reveal the answer.")


def get_truth():
    return chat_with_gpt("Give me one deep, thought-provoking truth or dare question for self-reflection.")


def detect_mood(query):
    q = query.lower()
    if any(w in q for w in ["sad", "crying", "depressed", "unhappy", "miserable"]):
        return "sad"
    if any(w in q for w in ["tired", "exhausted", "sleepy", "fatigue"]):
        return "tired"
    if any(w in q for w in ["stressed", "anxious", "overwhelmed", "pressure", "panic"]):
        return "stressed"
    if any(w in q for w in ["lonely", "alone", "no one", "nobody"]):
        return "lonely"
    if any(w in q for w in ["happy", "excited", "great", "awesome", "amazing", "fantastic"]):
        return "happy"
    return None


def mood_response(mood):
    responses = {
        "sad": ("I'm here for you 💙 It's okay to feel sad sometimes. Take a deep breath. "
                "Would you like to talk about it, or shall I suggest something to lift your spirits? [STICKER:hug]",),
        "tired": ("Rest is productive too! 🌙 You've been working hard. "
                  "Try a 20-minute power nap or some light stretching. [STICKER:sleepy]",),
        "stressed": ("Hey, pause for a second. 🌿 Take 3 slow deep breaths. "
                     "You've handled tough things before — you can handle this too. [STICKER:calm]",),
        "lonely": ("You're not alone — I'm right here! 🤗 "
                   "Sometimes loneliness is just a signal to reconnect with yourself or someone you care about. [STICKER:hug]",),
        "happy": ("That energy is CONTAGIOUS! 🎉 Keep riding that wave! [STICKER:happy]",),
    }
    mood_history.append({"mood": mood, "time": datetime.datetime.now().strftime("%H:%M")})
    return responses.get(mood, ("I see you. Let me know how I can help! 💙",))[0]


def plan_my_day():
    tasks = load_tasks()
    task_str = ", ".join(tasks) if tasks else "no specific tasks"
    prompt = (
        f"Create a practical, motivating daily schedule for someone with these tasks: {task_str}. "
        "Include wake-up time, work blocks, breaks, meals, exercise, and wind-down. "
        "Use time slots (e.g., 7:00 AM - ...). Keep it under 200 words and energizing."
    )
    return "📅 Here's your personalized day plan:\n\n" + chat_with_gpt(prompt)


def focus_mode_toggle():
    global focus_mode_active
    focus_mode_active = not focus_mode_active
    if focus_mode_active:
        notifications.clear()
        return ("🎯 FOCUS MODE ACTIVATED! Distractions cleared. "
                "Starting a 25-minute Pomodoro session. You've got this! "
                "I'll remind you when it's break time. [STICKER:focus]")
    return "Focus mode deactivated. Welcome back! 😊 [STICKER:happy]"


def break_mode():
    options = [
        "🌱 Step outside for 5 minutes and notice 3 things around you.",
        "💧 Drink a full glass of water and do 10 slow neck rolls.",
        "🎵 Put on your favourite song and just vibe — no screens.",
        "🧘 Try box breathing: inhale 4s, hold 4s, exhale 4s, hold 4s. Repeat 3x.",
        "🚶 Take a short walk, even just around your room.",
    ]
    return random.choice(options) + " [STICKER:relax]"


def smart_suggestion():
    hour = datetime.datetime.now().hour
    if 6 <= hour < 9:
        suggestions = [
            "🌅 Morning tip: Drink water before coffee — it jumpstarts your metabolism!",
            "📖 Try 10 minutes of reading before checking your phone.",
            "🧘 A 5-minute stretch now sets a calm tone for the whole day.",
        ]
    elif 9 <= hour < 12:
        suggestions = [
            "💡 Peak focus hours! Tackle your hardest task now.",
            "🎯 Try the 2-minute rule: if a task takes under 2 mins, do it now.",
            "📝 Write down your top 3 priorities for today.",
        ]
    elif 12 <= hour < 14:
        suggestions = [
            "🥗 Eat a balanced lunch — your brain needs fuel!",
            "🚶 A post-lunch walk improves afternoon focus by up to 25%.",
            "😴 A 20-minute nap is scientifically proven to boost performance.",
        ]
    elif 14 <= hour < 18:
        suggestions = [
            "☕ Afternoon slump? Try green tea instead of another coffee.",
            "📋 Review your task list — cross off what's done, plan what's left.",
            "💬 This is a great time for collaboration or meetings.",
        ]
    elif 18 <= hour < 21:
        suggestions = [
            "🌇 Evening wind-down: avoid screens 1 hour before bed.",
            "📓 Journal 3 things you accomplished today — celebrate progress!",
            "🏃 Light exercise now improves sleep quality significantly.",
        ]
    else:
        suggestions = [
            "🌙 Late night? Try to sleep before 12 AM for optimal recovery.",
            "📵 Put your phone in another room — deeper sleep guaranteed.",
            "🧘 Progressive muscle relaxation helps you fall asleep faster.",
        ]
    return random.choice(suggestions)


def suggest_related_tasks(new_task):
    prompt = (
        f"Someone just added this task: '{new_task}'. "
        "Suggest 2-3 short, related sub-tasks or follow-up actions in bullet points. "
        "Keep it concise and practical, under 60 words."
    )
    return chat_with_gpt(prompt)


def get_dashboard_stats():
    tasks = load_tasks()
    return {
        "total_tasks": len(tasks),
        "completed_tasks": completed_tasks_count,
        "reminders_set": reminders_set_count,
        "focus_mode": focus_mode_active,
        "daily_reminders": daily_reminders,
        "mood_history": mood_history[-5:],
        "session_messages": len(session_memory) // 2,
    }


def _screen_intent_and_mode(query_stripped: str):
    """Heuristic screen intent detection.

    Returns:
      (should_analyze: bool, mode: str)
    """
    q = query_stripped.lower().strip()

    # Strong triggers
    read_like = any(k in q for k in [
        "read this",
        "read the screen",
        "read what's on",
        "what does this say",
        "what does it say",
        "what does it say on",
        "what does it say here",
        "what's on my screen",
        "whats on my screen",
        "what is on my screen",
        "what is on the screen",
        "look at this",
        "look at the screen",
        "scan this",
        "ocr",
    ])

    summarize_like = any(k in q for k in [
        "summarize this",
        "summarize this page",
        "summarize page",
        "summarize the page",
        "describe this",
        "describe the page",
        "what is this page",
        "what is shown",
    ])

    actions_like = any(k in q for k in [
        "what should i do next",
        "what do i do next",
        "what do i do",
        "what's next",
        "what should be next",
        "i'm stuck",
        "im stuck",
        "i am stuck",
        "help me",
        "help with this",
        "how do i",
        "how to",
        "next steps",
        "steps",
        "action",
        "actions",
        "button",
        "click",
        "error",
        "warning",
        "failed",
    ])

    full_analyze_like = any(k in q for k in [
        "analyze my screen",
        "analyze screen",
        "analyze the screen",
        "what's on my screen",
        "whats on my screen",
    ])

    if not (read_like or summarize_like or actions_like or full_analyze_like):
        return (False, "ocr")

    # Mode selection priority
    if actions_like:
        return (True, "analyze_actions")
    if summarize_like:
        return (True, "summarize")
    # default readable text
    return (True, "ocr")


def executeCommand(query):
    global focus_mode_active
    query_stripped = query.lower().strip()

    should_analyze, inferred_mode = _screen_intent_and_mode(query_stripped)
    if should_analyze:
        # Return mode so frontend can run the right analysis immediately
        return {"reply": "SCREEN_CAPTURE_REQUIRED", "mode": inferred_mode}

    if "notification" in query_stripped and any(
        phrase in query_stripped for phrase in ["summarize", "summary", "latest", "recent", "show"]
    ):
        return _summarize_notifications()

    file_management_result = _handle_file_management(query)
    if file_management_result:
        return file_management_result

    search_result = _handle_search_command(query)
    if search_result:
        return search_result

    power_result = _handle_power_command(query_stripped)
    if power_result:
        return power_result

    if any(phrase in query_stripped for phrase in ["what time", "the time", "current time", "time now"]):
        return datetime.datetime.now().strftime("It's %I:%M %p.")

    if any(phrase in query_stripped for phrase in ["what date", "the date", "today's date", "today date"]):
        return datetime.datetime.now().strftime("Today is %A, %B %d, %Y.")

    open_match = re.match(r"^(?:open|launch|start)\s+(.+)$", query.strip(), re.IGNORECASE)
    if open_match:
        open_target = open_match.group(1).strip()
        if open_target.lower() not in {"focus mode", "break mode", "daily plan"}:
            return _open_local_resource(open_target)

    hard_triggers = [
        "add task", "show tasks", "remove task", "set reminder", "set alarm",
        "set daily reminder", "increase volume", "decrease volume", "i'm bored",
        "im bored", "riddle", "quiz", "truth", "plan my day", "daily plan",
        "focus mode", "break mode", "take a break", "suggest", "tip", "advice",
        "dashboard", "stats", "how am i", "my mood", "play ", "who is the most beautiful",
        "shutdown laptop", "restart laptop", "lock laptop", "quit", "exit", "bye",
        "serendipity feed", "devils mode", "devil's mode", "the time", "the date", "open ",
    ]

    if not any(t in query_stripped for t in hard_triggers):
        try:
            action_prompt = (
                "You are T.A.R.S-D. Decide whether the request can be handled by a local tool. "
                "If yes, output ONLY a single JSON object with the schema exactly as specified. "
                "If no, output general_chat.\n\n"
                "Schema:\n"
                "{\"action\":\"open_document\",\"payload\":{\"keywords\":[\"...\"]}}\n"
                "{\"action\":\"add_task\",\"payload\":{\"task\":\"...\"}}\n"
                "{\"action\":\"show_tasks\",\"payload\":{}}\n"
                "{\"action\":\"set_reminder\",\"payload\":{\"task\":\"...\",\"minutes\":10}}\n"
                "{\"action\":\"set_daily_reminder\",\"payload\":{\"task\":\"...\",\"hour\":9,\"minute\":30}}\n"
                "{\"action\":\"general_chat\",\"payload\":{\"reply\":\"...\"}}\n\n"
                "User request: " + query + "\n"
            )
            llm_text = chat_with_gpt(action_prompt)
            parsed = action_parser(query, llm_text)
            if parsed:
                act = (parsed.get("type") or "").strip().lower()
                payload = parsed.get("payload") or {}
                if act == "open_document":
                    return open_document_by_keywords(payload.get("keywords") or [])
                if act == "add_task":
                    return add_task(str(payload.get("task") or "").strip())
                if act == "show_tasks":
                    return show_tasks()
                if act == "set_reminder":
                    return set_reminder(
                        str(payload.get("task") or "your scheduled alarm").strip(),
                        int(payload.get("minutes") or 10),
                    )
                if act == "set_daily_reminder":
                    return set_daily_reminder(
                        str(payload.get("task") or "").strip(),
                        int(payload.get("hour") or 9),
                        int(payload.get("minute") or 0),
                    )
                if act == "general_chat":
                    return str(payload.get("reply") or "Here you go!")
        except Exception:
            pass

    mood = detect_mood(query_stripped)
    if mood and mood != "happy":
        return mood_response(mood)

    if "add task" in query_stripped:
        task = query_stripped.replace("add task", "").strip()
        suggestion = suggest_related_tasks(task)
        return add_task(task) + f"\n\n💡 Related tasks you might consider:\n{suggestion} [STICKER:think]"

    if "show tasks" in query_stripped or "to-do list" in query_stripped:
        return show_tasks()

    if "remove task" in query_stripped:
        try:
            return remove_task(int(query_stripped.split()[-1]))
        except Exception:
            return "Please specify the task number to remove."

    if "set reminder" in query_stripped or "set alarm" in query_stripped:
        match_task = re.search(r"set (?:reminder|alarm) for (.+?) in (\d+) minutes", query_stripped)
        match_no_task = re.search(r"set (?:reminder|alarm) in (\d+) minutes", query_stripped)
        if match_task:
            return set_reminder(match_task.group(1).strip(), int(match_task.group(2)))
        if match_no_task:
            return set_reminder("your scheduled alarm", int(match_no_task.group(1)))
        return "Say 'set alarm in 10 minutes' or 'set reminder for meeting in 10 minutes'."

    if "set daily reminder" in query_stripped:
        match = re.search(r"set daily reminder for (.+?) at (\d+):(\d+)", query_stripped)
        if match:
            return set_daily_reminder(match.group(1).strip(), int(match.group(2)), int(match.group(3)))
        return "Please say: 'set daily reminder for [task] at HH:MM'"

    if "increase volume" in query_stripped:
        return set_volume(0.1)
    if "decrease volume" in query_stripped:
        return set_volume(-0.1)

    if "i'm bored" in query_stripped or "im bored" in query_stripped or query_stripped == "bored":
        return get_bored_response()

    if "riddle" in query_stripped:
        return get_riddle() + " [STICKER:think]"
    if "quiz" in query_stripped or "trivia" in query_stripped:
        return get_quiz() + " [STICKER:think]"
    if "truth" in query_stripped and "dare" not in query_stripped:
        return get_truth()

    if "plan my day" in query_stripped or "daily plan" in query_stripped:
        return plan_my_day() + " [STICKER:plan]"

    if "focus mode" in query_stripped:
        return focus_mode_toggle()

    if "break mode" in query_stripped or "take a break" in query_stripped:
        return break_mode()

    if "suggest" in query_stripped or "tip" in query_stripped or "advice" in query_stripped:
        return smart_suggestion()

    if "dashboard" in query_stripped or "stats" in query_stripped:
        s = get_dashboard_stats()
        return f"DASHBOARD:{s['total_tasks']}:{s['completed_tasks']}:{s['reminders_set']}:{s['focus_mode']}"

    if "how am i" in query_stripped or "my mood" in query_stripped:
        if mood_history:
            last = mood_history[-1]
            return f"Last detected mood: {last['mood']} at {last['time']}. Want to talk about how you're feeling?"
        return "I haven't detected any mood signals yet. Tell me how you're feeling! 😊"

    if "play stone paper scissors" in query_stripped:
        choices = ["stone", "paper", "scissors"]
        assistant_choice = random.choice(choices)
        return f"Let's play! I chose {assistant_choice}. What's your move? [STICKER:game]"

    if query_stripped.startswith("play ") and "stone paper scissors" not in query_stripped:
        song = query_stripped.replace("play ", "", 1).strip()
        search_query = quote_plus(song)
        webbrowser.open(f"https://www.youtube.com/results?search_query={search_query}")
        return f"Searching YouTube for {song}. 🎵 [STICKER:music]"

    if ".com" in query_stripped:
        website = query_stripped.split()[-1]
        if not website.startswith("http://") and not website.startswith("https://"):
            website = "https://" + website
        webbrowser.open(website)
        return f"Opening {website} in browser. 🌐"

    # fallback
    return chat_with_gpt(query)


@app.route("/")
def index():
    frontend_url = os.environ.get("FRONTEND_URL", "http://127.0.0.1:3000").rstrip("/")
    return f"""
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>T.A.R.S-D Backend</title>
    <style>
body{{font-family:system-ui,Arial,sans-serif;margin:0;min-height:100vh;color:#e5e7eb;background:#0b1220;display:grid;place-items:center}}
      .card{{max-width:720px;margin:24px;padding:28px;border-radius:24px;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.18);box-shadow:0 24px 80px rgba(0,0,0,0.35)}}
      h1{{margin:0 0 8px;font-size:1.8rem}}
      p{{margin:0 0 16px;line-height:1.6;color:#cbd5e1}}
      code{{background:rgba(255,255,255,0.08);padding:2px 6px;border-radius:8px}}
      a{{color:#7dd3fc}}
      ul{{margin:16px 0 0;padding-left:20px;color:#cbd5e1}}
      li{{margin:8px 0}}
      .wrap{{display:none}}
    </style>
  </head>
  <body>
    <div class="card">
      <h1>T.A.R.S-D backend is running</h1>
      <p>
        Start the Next frontend separately, then open
        <a href="{frontend_url}" target="_blank" rel="noreferrer">{frontend_url}</a>.
      </p>
      <p>
        Backend APIs are available here, including <code>/api/command</code>,
        <code>/api/wake_status</code>, <code>/api/wake_toggle</code>,
        <code>/api/dashboard</code>, and <code>/api/screen/analyze</code>.
      </p>
      <ul>
        <li>Frontend dev: <code>cd frontend && npm run dev</code></li>
        <li>Backend dev: <code>python app.py</code></li>
      </ul>
    </div>
    <div class="wrap">
      <div style="margin-bottom:12px;font-weight:700;">Loading updated UI…</div>
      <iframe src="http://127.0.0.1:3000" title="T.A.R.S-D UI"></iframe>
    </div>
  </body>
</html>
"""



@app.route("/api/command", methods=["POST"])
def command():
    data = request.get_json() or {}
    query = str(data.get("query") or data.get("message") or "").strip()
    if not query:
        return jsonify({"reply": "I didn't catch that."})

    result = executeCommand(query)
    if isinstance(result, dict):
        return jsonify(result)

    return jsonify({"reply": result})


@app.route("/api/wake_toggle", methods=["POST"])
def wake_toggle():
    global wakeword_enabled
    data = request.get_json(silent=True) or {}
    enabled = data.get("enabled")
    with wakeword_lock:
        wakeword_enabled = (not wakeword_enabled) if enabled is None else bool(enabled)
    return jsonify({"status": "ok", **wakeword_status()})


@app.route("/api/wake_status", methods=["GET"])
def wake_status_api():
    return jsonify(wakeword_status())


@app.route("/get_notifications", methods=["GET"])
def get_notifications():
    global notifications
    if focus_mode_active:
        return jsonify({"notifications": []})
    current = notifications.copy()
    notifications.clear()
    return jsonify({"notifications": current})


@app.route("/notify", methods=["POST"])
def notify():
    data = request.get_json() or {}
    msg = data.get("message", "")
    if msg:
        _remember_notification(msg)
    return jsonify({"status": "ok"})


@app.route("/api/dashboard", methods=["GET"])
def dashboard_api():
    return jsonify(get_dashboard_stats())


def _decode_data_url_to_image(data_url: str) -> io.BytesIO:
    if not data_url or not isinstance(data_url, str):
        raise ValueError("Missing imageDataUrl")
    if "," not in data_url:
        raise ValueError("Invalid imageDataUrl")
    header, b64 = data_url.split(",", 1)
    if not header.lower().startswith("data:image/"):
        raise ValueError("Unsupported image header")
    raw = base64.b64decode(b64)
    return io.BytesIO(raw)


# ─── OCR (EasyOCR) helpers ───────────────────────────────────────────────────

_easyocr_reader = None
_easyocr_reader_lock = threading.Lock()


def _get_easyocr_reader():
    """Cached EasyOCR reader."""
    global _easyocr_reader
    with _easyocr_reader_lock:
        if _easyocr_reader is not None:
            return _easyocr_reader
        import easyocr
        _easyocr_reader = easyocr.Reader(["en"], gpu=False)
        return _easyocr_reader


def _preprocess_for_ocr(img_bgr):
    """Lightweight preprocessing for UI screenshots."""
    import cv2

    img = img_bgr
    h, w = img.shape[:2]

    scale = 1.5 if min(h, w) < 900 else 1.0
    if scale != 1.0:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    gray = cv2.bilateralFilter(gray, 9, 75, 75)

    thr = cv2.adaptiveThreshold(
        gray, 255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        31, 5
    )
    return thr


def _run_ocr_easyocr(image_bytes: bytes) -> str:
    import numpy as np
    import cv2

    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image")

    reader = _get_easyocr_reader()

    processed = _preprocess_for_ocr(img)
    if len(processed.shape) == 2:
        processed = cv2.cvtColor(processed, cv2.COLOR_GRAY2BGR)

    results = reader.readtext(processed, detail=0, paragraph=True)
    text = "\n".join([str(t).strip() for t in results if str(t).strip()])
    return text.strip()


def _summarize_text_groq(text: str, intent: str) -> str:
    if not text.strip():
        return "No readable text detected."
    if client is None:
        if "step-by-step" in intent.lower() or "safe guidance" in intent.lower():
            return (
                "I found text on the screen. Review the visible buttons or fields in this order:\n"
                f"{_local_text_summary(text, max_lines=6)}"
            )
        return _local_text_summary(text, max_lines=6)
    prompt = (
        "You are T.A.R.S-D. Provide a concise, accurate response. "
        "User intent: " + intent + "\n\n" +
        "TEXT (may be noisy OCR):\n" + (text or "")
    )
    return chat_with_gpt(prompt)


def _analyze_screen_with_gpt4o(image_data_url: str, mode: str) -> dict:
    """Use GPT-4o vision to analyze the screen image directly (no OCR needed)."""
    if openai_client is None:
        return {"used_vision": False}

    mode_prompts = {
        "ocr": (
            "Extract ALL visible text from this screenshot exactly as it appears. "
            "Preserve structure (headings, lists, code). Return only the extracted text."
        ),
        "summarize": (
            "Summarize what is shown on this screen in 3-5 concise sentences. "
            "Focus on the main content, purpose, and key information visible."
        ),
        "describe": (
            "Describe this screenshot in detail: what application/website is shown, "
            "what content is visible, and the overall layout."
        ),
        "analyze_actions": (
            "You are T.A.R.S-D, an AI assistant. Look at this screenshot and provide "
            "clear, actionable next steps for the user. Identify any errors, warnings, "
            "or important UI elements. Give a numbered checklist of what to do next. "
            "Be specific about button names and fields you can see."
        ),
    }

    prompt = mode_prompts.get(mode, mode_prompts["describe"])

    try:
        response = openai_client.chat.completions.create(
            model="gpt-4o",
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": image_data_url,
                                "detail": "high",
                            },
                        },
                    ],
                }
            ],
            max_tokens=1024,
        )
        result = response.choices[0].message.content.strip()
        return {"used_vision": True, "result": result}
    except Exception as e:
        print(f"[GPT-4o Vision] Error: {e}")
        return {"used_vision": False, "error": str(e)}

@app.route("/api/screen/analyze", methods=["POST"])
def screen_analyze():
    payload = request.get_json(silent=True) or {}
    image_data_url = payload.get("imageDataUrl")
    mode = str(payload.get("mode") or "ocr").strip().lower()

    try:
        image_io = _decode_data_url_to_image(image_data_url)
        image_bytes = image_io.getvalue()

        # ── Try GPT-4o vision first (best quality) ────────────────────────────
        vision_result = _analyze_screen_with_gpt4o(image_data_url, mode)
        if vision_result.get("used_vision"):
            result_text = vision_result["result"]
            # Still run OCR for the preview panel (lightweight)
            ocr_text = ""
            try:
                ocr_text = _run_ocr_easyocr(image_bytes)
            except Exception:
                pass
            return jsonify({"mode": mode, "ocrText": ocr_text, "resultText": result_text, "engine": "gpt-4o"})

        # ── Fallback: EasyOCR + Groq ──────────────────────────────────────────
        ocr_text = ""
        if mode in {"ocr", "summarize", "describe", "analyze_actions", "actions"}:
            ocr_text = _run_ocr_easyocr(image_bytes)

        if mode == "ocr":
            result_text = ocr_text or "No readable text detected."
        elif mode == "describe":
            result_text = (
                "I can't do full vision captioning locally. "
                "Here is the text I detected:\n\n" + (ocr_text or "No readable text detected.")
            )
        elif mode == "summarize":
            result_text = _summarize_text_groq(ocr_text or "", "Summarize the page shown.")
        elif mode in {"analyze_actions", "actions"}:
            instruction = (
                "The user wants screen assistance. "
                "Given the OCR text, provide step-by-step SAFE guidance on what to do next. "
                "Do NOT claim you can click or control the computer. "
                "If you can infer buttons/fields, mention them by their text exactly as seen. "
                "Keep it short and actionable with a quick checklist."
            )
            result_text = _summarize_text_groq(ocr_text or "", instruction)
        else:
            result_text = "Unknown mode. Use: ocr | summarize | describe | analyze_actions."

        return jsonify({"mode": mode, "ocrText": ocr_text, "resultText": result_text, "engine": "easyocr+groq"})
    except Exception as e:
        return jsonify({"error": str(e), "mode": mode}), 400

@app.route("/api/voice_listen", methods=["POST"])
def voice_listen():
    """Server-side voice capture (optional).

    Note: the UI currently uses browser SpeechRecognition, not this endpoint.
    Keeping this route makes the backend usable for alternate clients.
    """
    if not SR_AVAILABLE:
        return jsonify({"reply": "Speech recognition not available on this server."})
    try:
        recognizer = sr.Recognizer()
        with sr.Microphone() as source:
            recognizer.adjust_for_ambient_noise(source, duration=0.5)
            audio = recognizer.listen(source, timeout=5)
        text = recognizer.recognize_google(audio)
        result = executeCommand(text)
        if isinstance(result, dict):
            return jsonify({"transcript": text, **result})
        return jsonify({"transcript": text, "reply": result})
    except sr.WaitTimeoutError:
        return jsonify({"reply": "No speech detected. Try again.", "transcript": ""})
    except sr.UnknownValueError:
        return jsonify({"reply": "I couldn't understand that. Please speak clearly.", "transcript": ""})
    except Exception as e:
        return jsonify({"reply": f"Voice error: {str(e)}", "transcript": ""})


def _ensure_wakeword_thread_started():
    global wakeword_thread
    if wakeword_thread is not None and wakeword_thread.is_alive():
        return
    wakeword_thread = threading.Thread(target=_wakeword_loop, daemon=True)
    wakeword_thread.start()


if __name__ == "__main__":
    _ensure_wakeword_thread_started()
    backend_port = int(os.environ.get("BACKEND_PORT", "5000"))
    print("==================================")
    print("T.A.R.S-D Web Server Running!")
    print(f"Open http://127.0.0.1:{backend_port} in your browser")
    print("==================================")
    app.run(host="0.0.0.0", port=backend_port, debug=False)
