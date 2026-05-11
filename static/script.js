// ─── DOM REFERENCES ─────────────────────────────────────────────────────────────
const micBtn = document.getElementById('micBtn');
const chatBox = document.getElementById('chatBox');
const statusText = document.getElementById('status');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const avatarEmoji = document.getElementById('avatarEmoji');
const avatarOrb = document.getElementById('avatarOrb');
const toastArea = document.getElementById('toastArea');
const stickerOverlay = document.getElementById('stickerOverlay');

// ─── SPEECH RECOGNITION SETUP ───────────────────────────────────────────────────
window.SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isListening = false;
let isSpeaking = false;

// ─── STICKER MAP ─────────────────────────────────────────────────────────────────
// Using Tenor/Giphy-style embed URLs (free animated emojis via tenor)
const STICKERS = {
    happy:  'https://media.tenor.com/5GsKFQjBZDkAAAAi/happy-dance.gif',
    hug:    'https://media.tenor.com/PoHMCBmzasYAAAAi/hug.gif',
    sleepy: 'https://media.tenor.com/9Fq9QKcmwTwAAAAi/sleepy.gif',
    calm:   'https://media.tenor.com/7jrfAYKHyagAAAAi/meditation.gif',
    think:  'https://media.tenor.com/KKIJCCVOVDgAAAAi/thinking.gif',
    focus:  'https://media.tenor.com/VG2Fgcx8HHUAAAAi/focus.gif',
    relax:  'https://media.tenor.com/4yHBfzMHwXcAAAAi/relaxed.gif',
    plan:   'https://media.tenor.com/8RMCaWwsrHwAAAAi/planning.gif',
    wave:   'https://media.tenor.com/lQEovSaXpXQAAAAi/bye.gif',
    music:  'https://media.tenor.com/ORDjEHJ4dNkAAAAi/music.gif',
    game:   'https://media.tenor.com/WEKNfJVSVOkAAAAi/gaming.gif',
    bored:  'https://media.tenor.com/Bg1k3H8jTAsAAAAi/bored.gif',
};

// ─── AVATAR STATE ────────────────────────────────────────────────────────────────
function setAvatar(state) {
    const states = {
        idle:     { emoji: '🤖', class: '' },
        thinking: { emoji: '🤔', class: 'thinking' },
        speaking: { emoji: '🗣️', class: 'speaking' },
        happy:    { emoji: '😊', class: 'happy' },
        listening:{ emoji: '👂', class: 'listening-state' },
        focus:    { emoji: '🎯', class: 'focus-state' },
        error:    { emoji: '😵', class: '' },
    };
    const s = states[state] || states.idle;
    avatarEmoji.textContent = s.emoji;
    avatarOrb.className = 'avatar-orb' + (s.class ? ' ' + s.class : '');
}

// ─── STICKER DISPLAY ─────────────────────────────────────────────────────────────
function showSticker(type) {
    const url = STICKERS[type];
    if (!url) return;
    stickerOverlay.innerHTML = `<img src="${url}" alt="${type} sticker" class="sticker-gif" />`;
    stickerOverlay.classList.add('visible');
    setTimeout(() => {
        stickerOverlay.classList.remove('visible');
        setTimeout(() => stickerOverlay.innerHTML = '', 500);
    }, 3500);
}

function extractAndShowSticker(text) {
    const match = text.match(/\[STICKER:(\w+)\]/);
    if (match) {
        showSticker(match[1]);
        return text.replace(/\[STICKER:\w+\]/g, '').trim();
    }
    return text;
}

// ─── TASK LIST RENDERER ──────────────────────────────────────────────────────────
function renderTaskList(responseText) {
    if (!responseText.startsWith('TASKS_LIST:')) return false;
    if (responseText === 'TASKS_EMPTY: Your to-do list is empty.') {
        addMessage('📋 Your to-do list is empty! Add tasks by saying "add task [your task]".', 'jarvis');
        return true;
    }

    const panel = document.getElementById('tasksPanel');
    const list = document.getElementById('tasksList');
    list.innerHTML = '';

    const raw = responseText.replace('TASKS_LIST:', '');
    const items = raw.split('|').filter(i => i.trim());

    items.forEach(item => {
        const match = item.match(/^(\d+)\. (.+)$/);
        if (!match) return;
        const num = match[1];
        const text = match[2];
        const li = document.createElement('li');
        li.className = 'task-item';
        li.innerHTML = `
            <span class="task-num">${num}</span>
            <span class="task-text">${text}</span>
            <button class="task-remove-btn" onclick="sendUserMessage('remove task ${num}')">✕</button>
        `;
        list.appendChild(li);
    });

    panel.style.display = 'block';
    addMessage(`📋 Showing your ${items.length} task(s) above.`, 'jarvis');
    return true;
}

// ─── DASHBOARD ───────────────────────────────────────────────────────────────────
function toggleDashboard() {
    const panel = document.getElementById('dashboardPanel');
    panel.classList.toggle('visible');
    if (panel.classList.contains('visible')) {
        fetchDashboard();
    }
}

async function fetchDashboard() {
    try {
        const res = await fetch('/api/dashboard');
        const data = await res.json();
        document.getElementById('dashTotal').textContent = data.total_tasks;
        document.getElementById('dashDone').textContent = data.completed_tasks;
        document.getElementById('dashReminders').textContent = data.reminders_set;
        const focusEl = document.getElementById('dashFocus');
        const focusCard = document.getElementById('dashFocusCard');
        focusEl.textContent = data.focus_mode ? 'ON 🎯' : 'OFF';
        focusCard.classList.toggle('focus-active', data.focus_mode);
    } catch (e) {
        console.warn('Dashboard fetch failed', e);
    }
}

// ─── BROWSER NOTIFICATIONS ────────────────────────────────────────────────────────
function requestNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }
}

function showBrowserNotification(msg) {
    if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('T.A.R.S-D Reminder', {
            body: msg,
            icon: 'https://img.icons8.com/color/96/artificial-intelligence.png',
        });
    }
    showToast(msg);
}

function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    toastArea.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('visible'));
    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 500);
    }, 5000);
}

// ─── NOTIFICATION POLLING (every 3 seconds) ───────────────────────────────────────
async function pollNotifications() {
    try {
        const res = await fetch('/get_notifications');
        const data = await res.json();
        if (data.notifications && data.notifications.length > 0) {
            data.notifications.forEach(msg => {
                showBrowserNotification(msg);
                addMessage(msg, 'jarvis');
                speakText(msg);
            });
        }
    } catch (e) {
        // Silent fail on poll
    }
}
setInterval(pollNotifications, 3000);

// ─── SPEECH RECOGNITION ──────────────────────────────────────────────────────────
window.onload = () => {
    requestNotificationPermission();
    setAvatar('idle');
    fetchDashboard();
    pollNotifications();
};

if (window.SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
        isListening = true;
        micBtn.classList.add('listening');
        statusText.innerText = "Listening...";
        setAvatar('listening');
        window.speechSynthesis.cancel();
    };

    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        sendUserMessage(transcript);
    };

    recognition.onerror = (event) => {
        console.error("Speech recognition error", event.error);
        statusText.innerText = event.error === 'no-speech' ? "No speech detected" : `Error: ${event.error}`;
        setAvatar('error');
        resetMic();
    };

    recognition.onend = () => {
        resetMic();
    };
} else {
    statusText.innerText = "Speech Recognition not supported in this browser.";
    micBtn.disabled = true;
    micBtn.style.opacity = 0.5;
}

micBtn.addEventListener('click', () => {
    if (isListening && recognition) {
        recognition.stop();
    } else if (recognition) {
        recognition.start();
    }
});

// ─── Screen capture + OCR ───────────────────────────────────────────────────
async function captureScreenFrameToDataUrl() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
            frameRate: 5,
        },
        audio: false,
    });

    try {
        const [track] = stream.getVideoTracks();
        const video = document.createElement('video');
        video.srcObject = new MediaStream([track]);
        await video.play();

        // Give the browser a moment to draw a frame.
        await new Promise(r => setTimeout(r, 400));

        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        return dataUrl;
    } finally {
        stream.getTracks().forEach(t => t.stop());
    }
}

async function analyzeScreen(mode) {
    try {
        statusText.innerText = 'Capturing screen...';
        setAvatar('thinking');
        setComposerLoading(true);

        const imageDataUrl = await captureScreenFrameToDataUrl();

        statusText.innerText = 'Analyzing screen...';
        const res = await fetch('/api/screen/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageDataUrl, mode })
        });
        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error || 'Screen analyze failed');
        }

        const result = data.resultText || '';
        if (data.ocrText) {
            addMessage('📝 OCR Text:\n' + data.ocrText.slice(0, 4000), 'jarvis');
        }
        addMessage(result, 'jarvis');
        speakText(result);
        statusText.innerText = 'Ready to assist';
        setAvatar('idle');
    } catch (e) {
        console.error(e);
        addMessage('Screen analysis failed: ' + (e && e.message ? e.message : String(e)), 'jarvis');
        statusText.innerText = 'Ready to assist';
        setAvatar('error');
    } finally {
        setComposerLoading(false);
    }
}

const analyzeBtn = document.getElementById('analyzeScreenBtn');
if (analyzeBtn) {
    analyzeBtn.addEventListener('click', () => {
        const sel = document.getElementById('analyzeModeSelect');
        const mode = sel ? sel.value : 'ocr';
        analyzeScreen(mode);
    });
}


// ─── WAKEWORD UI ─────────────────────────────────────────────────────────────
async function fetchWakeStatus() {
    try {
        const res = await fetch('/api/wake_status');
        const data = await res.json();
        const el = document.getElementById('wakewordStatus');
        const btn = document.getElementById('wakewordToggleBtn');
        if (!el || !btn) return;

        if (!data.enabled) {
            el.textContent = 'OFF';
            btn.textContent = 'Enable';
        } else {
            el.textContent = data.listening ? 'Listening...' : 'ON';
            btn.textContent = 'Disable';
        }
        return data;
    } catch (e) {
        // Silent
    }
}

async function toggleWakeword() {
    const btn = document.getElementById('wakewordToggleBtn');
    let wantEnabled = true;
    if (btn && btn.textContent.trim().toLowerCase().startsWith('disable')) {
        wantEnabled = false;
    }

    try {
        await fetch('/api/wake_toggle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: wantEnabled })
        });
    } catch (e) {
        // ignore
    }
    await fetchWakeStatus();
}

// Poll wakeword status
setInterval(fetchWakeStatus, 2000);


chatForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    sendUserMessage(text);
    chatInput.value = '';
    chatInput.focus();
});

// ─── CORE MESSAGE FUNCTIONS ───────────────────────────────────────────────────────
function resetMic() {
    isListening = false;
    micBtn.classList.remove('listening');
    setTimeout(() => {
        if (!isListening) {
            statusText.innerText = "Ready to assist";
            setAvatar('idle');
        }
    }, 2000);
}

function addMessage(text, sender) {
    // Handle task list special format
    if (text.startsWith('TASKS_LIST:') || text.startsWith('TASKS_EMPTY:')) {
        if (!renderTaskList(text)) {
            // fallback plain display
            const clean = text.replace(/TASKS_(?:LIST|EMPTY):/, '').replace(/\|/g, '\n').trim();
            _appendMsg(clean, sender);
        }
        return;
    }

    // Handle dashboard format (parsed in sendCommand)
    if (text.startsWith('DASHBOARD:')) return;

    // Extract sticker tag before display
    const cleanText = extractAndShowSticker(text);
    _appendMsg(cleanText, sender);
}

function _appendMsg(text, sender) {
    const msgDiv = document.createElement('div');
    msgDiv.classList.add('msg', sender);
    msgDiv.innerHTML = text.replace(/\n/g, '<br>');
    chatBox.appendChild(msgDiv);
    setTimeout(() => {
        chatBox.scrollTo({ top: chatBox.scrollHeight, behavior: 'smooth' });
    }, 50);
}

function setComposerLoading(isLoading) {
    sendBtn.disabled = isLoading;
    chatInput.disabled = isLoading;
}

function sendUserMessage(message) {
    if (!message) return;
    addMessage(message, 'user');
    statusText.innerText = "Analyzing...";
    setAvatar('thinking');
    setComposerLoading(true);
    sendCommand(message).finally(() => {
        setComposerLoading(false);
        if (!isListening) chatInput.focus();
    });
}

function speakText(text) {
    if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const cleanText = text.replace(/\[STICKER:\w+\]/g, '').replace(/[🎯📅💡🧩😴☕🎉🌅📖🧘💧🎵🚶📋📊]/gu, '');
        const utterance = new SpeechSynthesisUtterance(cleanText);

        const voices = window.speechSynthesis.getVoices();
        const preferred = voices.find(v =>
            v.name.includes("Google") || v.name.includes("Male") || v.name.includes("English")
        );
        if (preferred) utterance.voice = preferred;

        utterance.rate = 1.05;
        utterance.pitch = 0.95;
        utterance.volume = 1.0;

        utterance.onstart = () => {
            isSpeaking = true;
            statusText.innerText = "T.A.R.S-D is speaking...";
            setAvatar('speaking');
        };
        utterance.onend = () => {
            isSpeaking = false;
            statusText.innerText = "Ready to assist";
            setAvatar('idle');
        };

        window.speechSynthesis.speak(utterance);
    }
}

async function sendCommand(command) {
    try {
        const response = await fetch('/api/command', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: command })
        });

        const data = await response.json();

        if (data.reply) { 
            if (data.reply === 'SCREEN_CAPTURE_REQUIRED') {
                // Trigger safe screen OCR guidance flow.
                // Backend may provide an inferred mode.
                const modeFromBackend = data.mode;
                const sel = document.getElementById('analyzeModeSelect');
                const mode = modeFromBackend || (sel ? (sel.value || 'analyze_actions') : 'analyze_actions');
                if (sel && mode) sel.value = mode;
                analyzeScreen(mode);
                return;
            }

            // Handle dashboard response
            if (data.reply.startsWith('DASHBOARD:')) {
                const parts = data.reply.split(':');
                document.getElementById('dashTotal').textContent = parts[1] || '0';
                document.getElementById('dashDone').textContent = parts[2] || '0';
                document.getElementById('dashReminders').textContent = parts[3] || '0';
                const focusOn = parts[4] === 'True';
                document.getElementById('dashFocus').textContent = focusOn ? 'ON 🎯' : 'OFF';
                document.getElementById('dashFocusCard').classList.toggle('focus-active', focusOn);
                document.getElementById('dashboardPanel').classList.add('visible');
                addMessage('📊 Dashboard updated! Check the panel above.', 'jarvis');
                speakText('Dashboard updated');
                setAvatar('happy');
                return;
            }

            // Happy / positive response avatar
            const positiveWords = ['awesome', 'great', 'done', 'added', 'set', 'opening', 'complete', '✅', '🎉'];
            if (positiveWords.some(w => data.reply.toLowerCase().includes(w))) {
                setAvatar('happy');
                setTimeout(() => setAvatar('idle'), 3000);
            }

            // Focus mode avatar
            if (command.toLowerCase().includes('focus mode')) {
                setAvatar('focus');
            }

            addMessage(data.reply, 'jarvis');
            speakText(data.reply);
            statusText.innerText = "Ready to assist";
        } else {
            addMessage("I'm sorry, I couldn't process that response.", 'jarvis');
            statusText.innerText = "Ready to assist";
            setAvatar('idle');
        }

    } catch (error) {
        console.error("API error:", error);
        addMessage("Connection to server failed. Make sure Flask is running.", 'jarvis');
        statusText.innerText = "Connection Failed";
        setAvatar('error');
    }
}

// ─── VOICE LOAD FIX ──────────────────────────────────────────────────────────────
if (speechSynthesis.onvoiceschanged !== undefined) {
    speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
}