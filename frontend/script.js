const API_BASE = "http://127.0.0.1:5000/api";

/*============================================================
 EXTERNAL TEACHER API CONFIGURATION
 ============================================================
 LOCAL API (Flask backend):
   - Used for: Local EchoNote AI features
   - URL: http://127.0.0.1:5000/api

 CONFIG FILE LOCATION:
   - backend/config.py (not frontend/script.js)

 VARIABLES TO CHANGE LATER (in backend/config.py):
   - TEACHER_API_URL: External API base URL
   - TEACHER_API_TOKEN: Authentication token
   - TEACHER_WS_URL: WebSocket URL
   - ENABLE_LIVE_CAPTIONS: true/false

 HOW TO CHANGE:
   1. Edit backend/config.py directly
   2. Restart Flask server

 HOW TO CONNECT EXTERNAL API:
   1. Set enabled=true in backend/config.py
   2. Update post functions to use external API
   3. Add auth headers as needed
===========================================================*/

let TEACHER_API_CONFIG = {
    enabled: false,
    apiUrl: "",
    apiToken: "",
    wsUrl: "",
    enableLiveCaptions: false
};

async function loadTeacherConfig() {
    try {
        const response = await fetch(`${API_BASE}/config`);
        const data = await response.json();
        if (data.success && data.config) {
            TEACHER_API_CONFIG = {
                enabled: data.config.enabled || false,
                apiUrl: data.config.apiUrl || "",
                apiToken: "",
                wsUrl: data.config.wsUrl || "",
                enableLiveCaptions: data.config.enableLiveCaptions || false
            };
            console.log('[CONFIG] External API enabled:', TEACHER_API_CONFIG.enabled);
        }
    } catch(err) {
        console.log('[CONFIG] Using local API only');
    }
}

function getTeacherApiUrl() {
    return TEACHER_API_CONFIG.enabled ? TEACHER_API_CONFIG.apiUrl : "";
}

function isTeacherApiEnabled() {
    return TEACHER_API_CONFIG.enabled === true;
}

let isRecording = false;
let mediaRecorder = null;
let audioChunks = [];
let videoChunks = [];
let stream = null;
let audioStream = null;
let timerInterval = null;
let recordings = [];
let notes = [];
let savedTtsOutputs = [];
let currentRecording = null;
let settings = { theme: 'dark', accentColor: '#6366f1', voiceType: 'female', speechRate: 1 };
let currentTtsText = '';
let currentSummary = '';
let useSummaryForTts = false;

function clearLegacyData() {
    try {
        const oldRecordings = localStorage.getItem('echonote_recordings');
        const oldNotes = localStorage.getItem('echonote_notes');
        
        localStorage.removeItem('echonote_recordings');
        localStorage.removeItem('echonote_notes');
        localStorage.removeItem('echonote_saved_tts');
        
        console.log('[CLEANUP] Cleared localStorage legacy data');
    } catch(e) {
        console.error('[CLEANUP] Error clearing localStorage:', e);
    }
}

function detectMediaType(item) {
    if (item.media_type) return item.media_type;
    const type = (item.mimetype || item.type || '').toLowerCase();
    const name = (item.filename || item.name || '').toLowerCase();
    if (type.includes('audio')) return 'audio';
    if (type.includes('video')) return 'video';
    const audioExts = ['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac', '.aiff'];
    const videoExts = ['.mp4', '.mov', '.avi', '.mkv', '.wmv', '.m4v'];
    for (const ext of audioExts) { if (name.endsWith(ext)) return 'audio'; }
    for (const ext of videoExts) { if (name.endsWith(ext)) return 'video'; }
    if (name.endsWith('.webm')) return name.includes('video') ? 'video' : 'audio';
    return 'audio';
}

function getMediaUrl(recording) {
    if (recording.local && recording.path) return recording.path;
    return `${API_BASE}/media/${recording.id}`;
}

document.addEventListener('DOMContentLoaded', async () => {
    initSidebar();
    initLandingPage();
    clearLegacyData();
    initNavigation();
    initRecorder();
    initNotes();
    initSettings();
    initGallery();
    initSavedTts();
    initPostButtons();
    initChatAssistant();
    loadSettings();
    await loadTeacherConfig();
    await loadPublicBaseUrl();
    loadDataFromBackend();
    initMobileMenu();
    initGalleryFilters();
    initCleanup();
    testAPIConnection();
});

function initSidebar() {
    const sidebarToggle = document.getElementById('sidebarToggle');
    const sidebar = document.getElementById('sidebar');
    
    if (sidebarToggle && sidebar) {
        sidebarToggle.addEventListener('click', () => {
            sidebar.classList.toggle('collapsed');
        });
    }
}

function initLandingPage() {
    const enterBtn = document.getElementById('enterAppBtn');
    console.log("Enter App button found:", enterBtn);
    
    if (enterBtn) {
        enterBtn.addEventListener('click', () => {
            console.log("Enter App clicked");
            enterMainApp();
        });
    }

    const landingAboutBtn = document.getElementById('landingAboutBtn');
    if (landingAboutBtn) {
        landingAboutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            showLandingAbout();
        });
    }

    const backHomeBtn = document.getElementById('backHomeBtn');
    if (backHomeBtn) {
        backHomeBtn.addEventListener('click', () => {
            showLandingHome();
        });
    }

    const startAppBtn = document.getElementById('startAppBtn');
    if (startAppBtn) {
        startAppBtn.addEventListener('click', () => {
            enterMainApp();
        });
    }
}

function enterMainApp() {
    const landingPage = document.getElementById('landingPage');
    const appContainer = document.getElementById('appContainer');
    
    if (landingPage) {
        landingPage.classList.add('hidden');
    }
    
    if (appContainer) {
        appContainer.classList.remove('hidden');
    }
    
    console.log("Main app shown");
    loadDataFromBackend();
}

function showLandingAbout() {
    const landingPage = document.getElementById('landingPage');
    if (landingPage) {
        landingPage.classList.add('viewing-about');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showLandingHome() {
    const landingPage = document.getElementById('landingPage');
    if (landingPage) {
        landingPage.classList.remove('viewing-about');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function testAPIConnection() {
    try {
        const response = await fetch(`${API_BASE}/health`);
        if (response.ok) {
            const data = await response.json();
            console.log('[API] Backend OK. Recordings:', data.recordings_count, 'TTS:', data.saved_tts_count);
        }
    } catch(err) {
        console.error('[API] Connection failed:', err.message);
    }
}

function initMobileMenu() {
    const menuBtn = document.getElementById('mobileMenuBtn');
    const sidebar = document.getElementById('sidebar');
    if (menuBtn && sidebar) {
        menuBtn.addEventListener('click', () => sidebar.classList.toggle('open'));
        sidebar.addEventListener('click', (e) => {
            if (e.target === sidebar || e.target.tagName === 'LI') sidebar.classList.remove('open');
        });
    }
}

function initNavigation() {
    document.querySelectorAll('.nav-links li').forEach(link => {
        link.addEventListener('click', () => navigateTo(link.dataset.page));
    });
    document.querySelectorAll('.action-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const action = btn.dataset.action;
            switch(action) {
                case 'record': navigateTo('recorder'); break;
                case 'newnote':
                    navigateTo('notes');
                    document.getElementById('noteContent')?.focus();
                    break;
                case 'gallery': navigateTo('gallery'); break;
            }
        });
    });
}

function navigateTo(page) {
    document.querySelectorAll('.nav-links li').forEach(l => l.classList.remove('active'));
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelector(`[data-page="${page}"]`)?.classList.add('active');
    document.getElementById(page)?.classList.add('active');
}

async function initCamera() {
    const video = document.getElementById('cameraPreview');
    if (!video) return;
    try {
        stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
            audio: true
        });
        video.srcObject = stream;
        video.play();
    } catch(err) { console.error('Camera error:', err); showToast('Camera not available'); }
}

function initRecorder() {
    const recordBtn = document.getElementById('recordBtn');
    const recordingFormat = document.getElementById('recordingFormat');
    const recordingTimer = document.getElementById('recordingTimer');
    if (!recordBtn) return;

    initFilterControls();

    recordBtn.addEventListener('click', async () => {
        if (isRecording) stopRecording();
        else startRecording();
    });

    if (recordingFormat) {
        console.log('[Recorder] Initial recording format:', recordingFormat.value);
        recordingFormat.addEventListener('change', () => {
            console.log('[Recorder] Recording format changed to:', recordingFormat.value);
            updateRecorderUI(recordingFormat.value);
        });
        updateRecorderUI(recordingFormat.value);
    }

    async function startRecording() {
        const format = recordingFormat?.value || 'audio';
        try {
            if (format === 'audio') await startAudioRecording();
            else await startVideoRecording();
            isRecording = true;
            recordBtn.classList.add('recording');
            document.getElementById('recordingIndicator')?.classList.add('active');
            updateAudioUI('recording');
            let seconds = 0;
            timerInterval = setInterval(() => {
                seconds++;
                const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
                const secs = (seconds % 60).toString().padStart(2, '0');
                if (recordingTimer) recordingTimer.textContent = `${mins}:${secs}`;
            }, 1000);
            showToast('Recording...');
        } catch(err) { console.error(err); showToast('Could not start recording'); }
    }

    async function startAudioRecording() {
        audioChunks = [];
        audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(audioStream, { mimeType: 'audio/webm' });
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
        mediaRecorder.onstop = async () => {
            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            await uploadRecording(audioBlob, 'audio');
            if (audioStream) audioStream.getTracks().forEach(t => t.stop());
        };
        mediaRecorder.start(1000);
    }

    async function startVideoRecording() {
        videoChunks = [];
        if (!stream) await initCamera();
        mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9,opus' });
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) videoChunks.push(e.data); };
        mediaRecorder.onstop = async () => {
            const videoBlob = new Blob(videoChunks, { type: 'video/webm' });
            await uploadRecording(videoBlob, 'video');
        };
        mediaRecorder.start(1000);
    }

    async function stopRecording() {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
        if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
        isRecording = false;
        recordBtn.classList.remove('recording');
        document.getElementById('recordingIndicator')?.classList.remove('active');
        const timer = document.getElementById('recordingTimer');
        if (timer) timer.textContent = '00:00';
        if (recordingFormat?.value === 'audio') updateAudioUI('ready');
        showToast('Recording saved!');
    }

    function updateRecorderUI(format) {
        const camSec = document.getElementById('cameraPreviewSection');
        const audSec = document.getElementById('audioPreviewSection');
        const filterControls = document.getElementById('filterControls');
        
        console.log('[Recorder] Format changed to:', format);
        
        if (format === 'video') {
            if (camSec) camSec.style.display = '';
            if (audSec) audSec.style.display = 'none';
            if (filterControls) {
                filterControls.style.display = '';
                console.log('[Recorder] Filters panel shown for video mode');
            }
            initCamera();
        } else {
            if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
            if (camSec) camSec.style.display = 'none';
            if (audSec) audSec.style.display = '';
            if (filterControls) {
                filterControls.style.display = 'none';
                console.log('[Recorder] Filters panel hidden for audio mode');
            }
            
            // Stop camera preview filters
            const cameraPreview = document.getElementById('cameraPreview');
            if (cameraPreview) {
                cameraPreview.className = '';
            }
            
            // Reset filter states
            const filterToggle = document.getElementById('filterToggle');
            const filterButtons = document.querySelectorAll('.filter-btn');
            if (filterToggle) filterToggle.checked = true;
            filterButtons.forEach(btn => btn.classList.remove('active'));
            filterButtons[0]?.classList.add('active');
            
            updateAudioUI('ready');
        }
    }

    function updateAudioUI(status) {
        const icon = document.getElementById('audioMicIcon');
        const waveform = document.getElementById('audioWaveform');
        const statusEl = document.getElementById('audioStatus');
        console.log('[Audio] updateAudioUI called with status:', status);
        
        if (status === 'recording') {
            icon?.classList.add('recording');
            waveform?.classList.add('active');
            if (statusEl) { statusEl.textContent = 'Recording...'; statusEl.classList.add('recording'); }
        } else {
            icon?.classList.remove('recording');
            waveform?.classList.remove('active');
            if (statusEl) { 
                statusEl.textContent = 'Ready to record'; 
                statusEl.classList.remove('recording'); 
            }
        }
    }

    async function uploadRecording(blob, type) {
        const formData = new FormData();
        const timestamp = Date.now();
        const filename = type === 'video' ? `video_${timestamp}.webm` : `audio_${timestamp}.webm`;
        formData.append('video', blob, filename);
        formData.append('audio', blob, filename);

        try {
            const response = await fetch(`${API_BASE}/upload-recording`, { method: 'POST', body: formData });
            const data = await response.json();
            if (data.success) {
                recordings.unshift({
                    id: data.recording.id,
                    filename: data.recording.filename,
                    media_type: data.recording.media_type || type,
                    type: type,
                    created_at: new Date().toISOString(),
                    transcript: '',
                    summary: '',
                    path: data.media_url
                });
                updateDashboard();
                renderGallery();
                showToast('Recording saved!');
                transcribeRecording(blob, recordings[0]);
            }
        } catch(err) {
            console.error('Upload error:', err);
            const localUrl = URL.createObjectURL(blob);
            recordings.unshift({
                id: Date.now().toString(),
                filename,
                media_type: type,
                type,
                created_at: new Date().toISOString(),
                transcript: '',
                summary: '',
                path: localUrl,
                local: true
            });
            updateDashboard();
            renderGallery();
        }
    }

    async function transcribeRecording(blob, recording) {
        const captions = document.getElementById('captionsText');
        const langBadge = document.getElementById('detectedLanguage');
        if (captions) captions.textContent = 'Transcribing...';
        if (langBadge) {
            langBadge.textContent = '';
            langBadge.classList.remove('visible', 'english', 'arabic');
        }
        const formData = new FormData();
        formData.append('audio', blob, 'audio.webm');
        try {
            const response = await fetch(`${API_BASE}/speech-to-text`, { method: 'POST', body: formData });
            const data = await response.json();
            if (data.success && data.text) {
                recording.transcript = data.text;
                recording.detected_language = data.detected_language;

                await fetch(`${API_BASE}/recordings/${recording.id}/transcript`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        transcript: data.text,
                        detected_language: data.detected_language
                    })
                });

                if (captions) captions.textContent = data.text;
                if (data.language_name && langBadge) {
                    const langClass = data.detected_language === 'ar' ? 'arabic' : 'english';
                    langBadge.textContent = data.language_name;
                    langBadge.classList.add('visible', langClass);
                }
                const tr = document.getElementById('transcriptionResult');
                if (tr) tr.querySelector('p').textContent = data.text;
                showToast('Transcription complete!');
            } else if (data.error) {
                showToast(data.error);
            }
        } catch(err) {
            console.error('Transcription error:', err);
            showToast('Transcription failed');
        }
    }

    function initFilterControls() {
        const filterToggle = document.getElementById('filterToggle');
        const filterOptions = document.getElementById('filterOptions');
        const filterButtons = document.querySelectorAll('.filter-btn');
        const cameraPreview = document.getElementById('cameraPreview');
        const filterEffects = document.getElementById('filterEffects');

        console.log('[Filter] Initializing filter controls');

        if (!filterToggle || !filterOptions || !filterButtons.length) {
            console.log('[Filter] Filter controls not found');
            return;
        }

        const applyCSSFilter = (filterName) => {
            console.log('[Filter] Applying CSS filter class:', filterName);
            if (!cameraPreview) return;
            
            // Remove all existing filter classes
            cameraPreview.classList.remove('filter-beauty', 'filter-cinematic', 'filter-glow', 'filter-blur');
            
            // Add the new filter class
            cameraPreview.classList.add(`filter-${filterName}`);
            console.log('[Filter] Class applied to video preview:', cameraPreview.className);
        };

        const clearFilters = () => {
            console.log('[Filter] Clearing all filters');
            if (!cameraPreview) return;
            cameraPreview.classList.remove('filter-beauty', 'filter-cinematic', 'filter-glow', 'filter-blur');
            console.log('[Filter] Classes on video preview:', cameraPreview.className);
        };

        filterToggle.addEventListener('change', () => {
            const isEnabled = filterToggle.checked;
            console.log('[Filter] Toggle changed:', isEnabled ? 'ON' : 'OFF');

            filterButtons.forEach(btn => {
                btn.disabled = !isEnabled;
                btn.style.opacity = isEnabled ? '1' : '0.5';
                btn.style.cursor = isEnabled ? 'pointer' : 'not-allowed';
            });

            if (!isEnabled) {
                if (filterEffects) filterEffects.classList.remove('active');
                filterButtons.forEach(btn => btn.classList.remove('active'));
                clearFilters();
                console.log('[Filter] Filters disabled, effects hidden, CSS classes cleared');
            } else {
                const activeBtn = filterOptions.querySelector('.filter-btn.active');
                if (activeBtn) {
                    applyCSSFilter(activeBtn.dataset.filter);
                    console.log('[Filter] Applying active filter:', activeBtn.dataset.filter);
                }
            }
        });

        filterButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                const isEnabled = filterToggle.checked;
                console.log('[Filter] Button clicked:', btn.dataset.filter, 'enabled:', isEnabled);

                if (!isEnabled) {
                    console.log('[Filter] Filters disabled, ignoring click');
                    return;
                }

                filterButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                applyCSSFilter(btn.dataset.filter);
                console.log('[Filter] Applied filter:', btn.dataset.filter);
            });
        });
    }
}

function initNotes() {
    const noteContent = document.getElementById('noteContent');
    const summarizeBtn = document.getElementById('summarizeBtn');
    const voiceSelect = document.getElementById('voiceSelect');
    const convertBtn = document.getElementById('convertBtn');
    const saveTtsBtn = document.getElementById('saveTtsBtn');
    const useOriginalCheckbox = document.getElementById('useOriginalCheckbox');
    const summaryDisplay = document.getElementById('summaryDisplay');

    loadTtsVoices();

    async function loadTtsVoices() {
        try {
            const response = await fetch(`${API_BASE}/tts-voices`);
            const data = await response.json();
            if (data.success && voiceSelect) {
                voiceSelect.innerHTML = data.voices.map(v => 
                    `<option value="${v.id}">${v.name}</option>`
                ).join('');
            }
        } catch(err) { console.error('Failed to load voices:', err); }
    }

    if (summarizeBtn) {
        summarizeBtn.addEventListener('click', async () => {
            const text = noteContent?.value.trim();
            if (!text || text.length < 20) {
                showToast('Enter at least 20 characters to summarize');
                return;
            }
            summarizeBtn.disabled = true;
            summarizeBtn.textContent = 'Summarizing...';
            try {
                const response = await fetch(`${API_BASE}/summarize`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text })
                });
                const data = await response.json();
                if (data.success) {
                    currentSummary = data.summary;
                    if (summaryDisplay) {
                        summaryDisplay.innerHTML = `
                            <div class="summary-box">
                                <h4>AI Summary:</h4>
                                <p>${escapeHtml(data.summary)}</p>
                                <small>Original: ${data.original_length} chars → Summary: ${data.summary_length} chars</small>
                            </div>
                        `;
                    }
                    showToast('Summary generated!');
                } else {
                    showToast(data.error || 'Summary failed');
                }
            } catch(err) {
                console.error('Summary error:', err);
                showToast('Summary failed');
            } finally {
                summarizeBtn.disabled = false;
                summarizeBtn.textContent = 'Summarize';
            }
        });
    }

    if (convertBtn) {
        convertBtn.addEventListener('click', async () => {
            const text = noteContent?.value.trim();
            const textToUse = (useOriginalCheckbox?.checked || !currentSummary) ? text : currentSummary;
            if (!textToUse) {
                showToast('Enter text to convert');
                return;
            }
            const voice = voiceSelect?.value || 'en';
            convertBtn.disabled = true;
            convertBtn.textContent = 'Generating...';
            try {
                const response = await fetch(`${API_BASE}/text-to-speech`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text: textToUse, voice })
                });
                const data = await response.json();
                if (data.success) {
                    currentTtsText = textToUse;
                    if (data.tts_output) {
                        savedTtsOutputs.unshift(data.tts_output);
                        renderSavedTts();
                    }
                    playTtsAudio(data.audio_url);
                    showToast('Speech generated!');
                } else {
                    showToast(data.error || 'TTS failed');
                }
            } catch(err) {
                console.error('TTS error:', err);
                showToast('TTS failed');
            } finally {
                convertBtn.disabled = false;
                convertBtn.textContent = 'Convert to Speech';
            }
        });
    }

    function playTtsAudio(url) {
        const audioPlayer = document.getElementById('audioPlayer');
        const videoPlayer = document.getElementById('videoPlayer');
        const modal = document.getElementById('audioPlayerModal');
        const modalTitle = modal?.querySelector('h3');
        const closeBtn = document.getElementById('closeModal');

        const closeModal = () => {
            modal.classList.remove('active');
            if (audioPlayer) { audioPlayer.pause(); audioPlayer.src = ''; }
            if (videoPlayer) { videoPlayer.pause(); videoPlayer.src = ''; }
        };

        if (videoPlayer) videoPlayer.style.display = 'none';
        if (audioPlayer) {
            audioPlayer.style.display = 'block';
            audioPlayer.src = url;
            if (modalTitle) modalTitle.textContent = 'Preview Speech';
            if (modal) {
                modal.classList.add('active');
                modal.onclick = (e) => { if (e.target === modal) closeModal(); };
            }
            if (closeBtn) closeBtn.onclick = closeModal;
            audioPlayer.play();
        }
    }

    if (saveTtsBtn) {
        saveTtsBtn.addEventListener('click', async () => {
            try {
                const response = await fetch(`${API_BASE}/saved-tts`);
                const data = await response.json();
                if (data.success && data.tts_outputs && data.tts_outputs.length > 0) {
                    const latest = data.tts_outputs[0];
                    savedTtsOutputs.unshift(latest);
                    renderSavedTts();
                    showToast('Speech saved!');
                    if (saveTtsBtn) saveTtsBtn.style.display = 'none';
                }
            } catch(err) {
                console.error('Save TTS error:', err);
                showToast('Failed to save');
            }
        });
    }

    document.getElementById('saveNoteBtn')?.addEventListener('click', async () => {
        const content = noteContent?.value.trim();
        if (!content) { showToast('Write something first'); return; }
        try {
            const response = await fetch(`${API_BASE}/notes`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content })
            });
            const data = await response.json();
            if (data.success) {
                notes.push(data.note);
                renderNotes();
                noteContent.value = '';
                showToast('Note saved!');
            } else {
                showToast(data.error || 'Failed to save note');
            }
        } catch(err) {
            console.error('Save note error:', err);
            showToast('Failed to save note');
        }
    });

    document.getElementById('ttsNoteBtn')?.addEventListener('click', () => navigateTo('notes'));
}

function initSavedTts() {
    renderSavedTts();
}

function renderSavedTts() {
    const container = document.getElementById('savedTtsList');
    if (!container) return;

    if (savedTtsOutputs.length === 0) {
        container.innerHTML = '<div class="empty-notes">No saved speech yet.</div>';
        return;
    }

    container.innerHTML = savedTtsOutputs.map(tts => `
        <div class="voice-card" data-id="${tts.id}">
            <div class="voice-card-title">${escapeHtml(tts.text?.substring(0, 30) || 'Speech')}${tts.text?.length > 30 ? '...' : ''}</div>
            <div class="voice-card-date">${new Date(tts.created_at).toLocaleDateString()}</div>
            <div class="voice-card-actions">
                <button class="play-btn" data-id="${tts.id}" title="Play">
                    <svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 2l10 6-10 6V2z"/></svg>
                </button>
                <button class="post-btn" data-id="${tts.id}" title="Post">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 8v4a1 1 0 001 1h8a1 1 0 001-1V8"/><polyline points="8 4 5 1 2 4"/><line x1="5" y1="1" x2="5" y2="8"/></svg>
                </button>
                <button class="delete-btn" data-id="${tts.id}" title="Delete">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 4h12M5 4V3a1 1 0 011-1h4a1 1 0 011 1v1M13 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V4"/></svg>
                </button>
            </div>
        </div>
    `).join('');

    container.querySelectorAll('.play-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const tts = savedTtsOutputs.find(t => t.id === btn.dataset.id);
            if (tts) playTtsItem(tts);
        });
    });

    container.querySelectorAll('.post-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const tts = savedTtsOutputs.find(t => t.id === btn.dataset.id);
            if (tts) {
                postGeneratedVoice(tts);
            }
        });
    });

    container.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteSavedTts(btn.dataset.id);
        });
    });
}

function playTtsItem(tts) {
    const modal = document.getElementById('audioPlayerModal');
    const audioPlayer = document.getElementById('audioPlayer');
    const videoPlayer = document.getElementById('videoPlayer');
    const modalTitle = modal?.querySelector('h3');

    if (videoPlayer) videoPlayer.style.display = 'none';
    if (audioPlayer && modalTitle) {
        audioPlayer.style.display = 'block';
        audioPlayer.src = `${API_BASE}/tts-audio/${tts.id}`;
        modalTitle.textContent = 'Play Speech';
        modal.classList.add('active');
        audioPlayer.play();
    }
}

async function deleteSavedTts(ttsId) {
    if (!confirm('Delete this speech permanently?')) return;
    try {
        const response = await fetch(`${API_BASE}/saved-tts/${ttsId}`, { method: 'DELETE' });
        const data = await response.json();
        if (data.success) {
            savedTtsOutputs = savedTtsOutputs.filter(t => t.id !== ttsId);
            renderSavedTts();
            showToast('Speech deleted');
        } else {
            showToast('Delete failed');
        }
    } catch(err) {
        console.error('Delete TTS error:', err);
        savedTtsOutputs = savedTtsOutputs.filter(t => t.id !== ttsId);
        renderSavedTts();
        showToast('Deleted locally');
    }
}

function initSettings() {
    document.querySelectorAll('.theme-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.body.setAttribute('data-theme', btn.dataset.theme);
            settings.theme = btn.dataset.theme;
            localStorage.setItem('echonote_settings', JSON.stringify(settings));
        });
    });

    document.querySelectorAll('.color-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.documentElement.style.setProperty('--primary', btn.dataset.color);
            settings.accentColor = btn.dataset.color;
            localStorage.setItem('echonote_settings', JSON.stringify(settings));
        });
    });

    document.getElementById('clearStorageBtn')?.addEventListener('click', () => {
        if (confirm('Clear all data?')) {
            localStorage.clear();
            recordings = [];
            notes = [];
            savedTtsOutputs = [];
            updateDashboard();
            renderNotes();
            renderGallery();
            renderSavedTts();
            showToast('Data cleared');
        }
    });
}

function initCleanup() {
    const cleanupBtn = document.getElementById('cleanupLegacyBtn');
    if (cleanupBtn) {
        cleanupBtn.addEventListener('click', async () => {
            if (!confirm('This will remove all old recordings and TTS outputs. Continue?')) return;
            try {
                cleanupBtn.disabled = true;
                cleanupBtn.textContent = 'Cleaning...';
                
                const response = await fetch(`${API_BASE}/cleanup`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ clear_recordings: true, clear_tts: true })
                });
                
                const data = await response.json();
                if (data.success) {
                    recordings = [];
                    savedTtsOutputs = [];
                    localStorage.removeItem('echonote_recordings');
                    localStorage.removeItem('echonote_saved_tts');
                    renderGallery();
                    renderSavedTts();
                    updateDashboard();
                    showToast('Cleanup complete!');
                } else {
                    showToast('Cleanup failed');
                }
            } catch(err) {
                console.error('Cleanup error:', err);
                showToast('Cleanup error');
            } finally {
                cleanupBtn.disabled = false;
                cleanupBtn.textContent = 'Clean Legacy Data';
            }
        });
    }
}

function initGallery() {
    document.getElementById('generateSummaryBtn')?.addEventListener('click', () => {
        const tr = document.getElementById('transcriptionResult');
        const text = tr?.querySelector('p')?.textContent;
        if (!text || text.includes('No transcription')) { showToast('No transcription'); return; }
        const sumResult = document.getElementById('summaryResult');
        if (sumResult) sumResult.querySelector('p').textContent = text.substring(0, 200) + '...';
        showToast('Summary generated!');
    });

    document.getElementById('downloadCaptionBtn')?.addEventListener('click', () => {
        const tr = document.getElementById('transcriptionResult');
        const text = tr?.querySelector('p')?.textContent;
        if (!text) { showToast('No caption'); return; }
        const blob = new Blob([text], { type: 'text/plain' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `caption_${Date.now()}.txt`;
        a.click();
        showToast('Downloaded');
    });

    document.getElementById('postOriginalTextBtn')?.addEventListener('click', () => {
        const tr = document.getElementById('transcriptionResult');
        const text = tr?.querySelector('p')?.textContent;
        if (!text || text.includes('No transcription')) { showToast('No transcription to post'); return; }
        postText(text, 'original');
    });

    document.getElementById('postSummaryBtn')?.addEventListener('click', () => {
        const sr = document.getElementById('summaryResult');
        const text = sr?.querySelector('p')?.textContent;
        if (!text || text.includes('No summary')) { showToast('No summary to post'); return; }
        postText(text, 'summary');
    });
}

function initPostButtons() {
    document.getElementById('postNoteBtn')?.addEventListener('click', () => {
        const noteContent = document.getElementById('noteContent');
        const text = noteContent?.value.trim();
        if (!text) { showToast('No note to post'); return; }
        postNote(text);
    });

    document.getElementById('postAllNoteBtn')?.addEventListener('click', () => {
        const noteContent = document.getElementById('noteContent');
        const text = noteContent?.value.trim();
        if (!text) { showToast('No note to post'); return; }
        postAll(text, 'note');
    });

    document.getElementById('postGeneratedVoiceBtn')?.addEventListener('click', () => {
        if (savedTtsOutputs.length === 0) { showToast('No generated voice to post'); return; }
        const latestTts = savedTtsOutputs[0];
        postGeneratedVoice(latestTts);
    });
}

function initGalleryFilters() {
    document.querySelectorAll('.gallery-filters button').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.gallery-filters button').forEach(b => b.classList.remove('filter-active'));
            btn.classList.add('filter-active');
            renderGallery(btn.dataset.filter);
        });
    });
}

async function loadDataFromBackend() {
    try {
        const response = await fetch(`${API_BASE}/recordings`);
        if (response.ok) {
            const data = await response.json();
            if (data.recordings && Array.isArray(data.recordings)) {
                const validRecordings = data.recordings.filter(rec => rec && rec.id && rec.filename);
                validRecordings.forEach(rec => {
                    const existing = recordings.find(r => r.id === rec.id);
                    if (existing) {
                        existing.transcript = rec.transcript || existing.transcript || '';
                        existing.detected_language = rec.detected_language || existing.detected_language || '';
                    } else {
                        recordings.push({
                            id: rec.id,
                            filename: rec.filename,
                            media_type: rec.media_type || detectMediaType(rec),
                            filepath: rec.filepath,
                            created_at: rec.created_at,
                            transcript: rec.transcript || '',
                            detected_language: rec.detected_language || '',
                            path: `/api/media/${rec.id}`
                        });
                    }
                });
                recordings = recordings.filter(r => r && r.id);
                renderGallery();
                updateDashboard();
            }
        }
    } catch(err) { console.log('Backend recordings unavailable'); }
    
    try {
        const response = await fetch(`${API_BASE}/saved-tts`);
        if (response.ok) {
            const data = await response.json();
            if (data.success && data.tts_outputs && Array.isArray(data.tts_outputs)) {
                savedTtsOutputs = data.tts_outputs.filter(t => t && t.id);
                renderSavedTts();
            }
        }
    } catch(err) { console.log('Backend TTS unavailable'); }

    try {
        const response = await fetch(`${API_BASE}/notes`);
        if (response.ok) {
            const data = await response.json();
            if (data.success && data.notes && Array.isArray(data.notes)) {
                notes = data.notes.filter(n => n && n.id);
                renderNotes();
            }
        }
    } catch(err) { console.log('Backend notes unavailable'); }
}

function loadRecordings() {
    recordings = [];
    renderGallery();
    updateDashboard();
}

function loadNotes() {
    // Notes are loaded from backend in loadDataFromBackend()
    // This function is kept for manual refresh if needed
    renderNotes();
}

function loadSavedTts() {
    savedTtsOutputs = [];
    renderSavedTts();
}

function loadSettings() {
    const saved = localStorage.getItem('echonote_settings');
    if (saved) {
        try {
            settings = { ...settings, ...JSON.parse(saved) };
            document.body.setAttribute('data-theme', settings.theme);
            document.documentElement.style.setProperty('--primary', settings.accentColor);
        } catch {}
    }
}

function updateDashboard() {
    const totalRec = document.getElementById('totalRecordings');
    const totalNotes = document.getElementById('totalNotes');
    const totalSummaries = document.getElementById('totalSummaries');
    if (totalRec) totalRec.textContent = recordings.length;
    if (totalNotes) totalNotes.textContent = notes.length;
    if (totalSummaries) totalSummaries.textContent = recordings.filter(r => r.transcript).length;
}

function renderGallery(filter = 'all') {
    const grid = document.getElementById('galleryGrid');
    if (!grid) return;
    let filtered = recordings;
    if (filter === 'audio') filtered = recordings.filter(r => detectMediaType(r) === 'audio');
    else if (filter === 'video') filtered = recordings.filter(r => detectMediaType(r) === 'video');

    if (filtered.length === 0) {
        grid.innerHTML = '<div class="empty-state"><p>No recordings yet.</p></div>';
        return;
    }

    grid.innerHTML = filtered.map(rec => {
        const isVideo = detectMediaType(rec) === 'video';
        const postBtnLabel = isVideo ? 'Post Video' : 'Post Audio';
        const icon = isVideo
            ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M10 9l5 3-5 3V9z"/></svg>'
            : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>';
        const transcriptHtml = rec.transcript ? `<div class="gallery-item-transcript"><strong>Transcript:</strong><p>${escapeHtml(rec.transcript.substring(0, 150))}${rec.transcript.length > 150 ? '...' : ''}</p></div>` : '';
        return `
            <div class="gallery-item" data-id="${rec.id}">
                <div class="gallery-item-thumbnail">${icon}<span class="media-type-badge">${isVideo ? 'Video' : 'Audio'}</span></div>
                <div class="gallery-item-info">
                    <h4>${escapeHtml(rec.filename)}</h4>
                    <p>${new Date(rec.created_at).toLocaleString()}</p>
                    ${transcriptHtml}
                    <div class="gallery-item-actions">
                        <button class="play-btn" data-id="${rec.id}">Play</button>
                        <button class="view-btn" data-id="${rec.id}">View</button>
                        <button class="delete-btn" data-id="${rec.id}">Delete</button>
                    </div>
                    <div class="gallery-item-actions gallery-item-post">
                        <button class="post-btn" data-id="${rec.id}" data-type="${isVideo ? 'video' : 'audio'}">${postBtnLabel}</button>
                        <button class="post-all-btn" data-id="${rec.id}">Post All</button>
                    </div>
                </div>
            </div>`;
    }).join('');

    grid.querySelectorAll('.play-btn').forEach(btn => btn.addEventListener('click', () => playRecording(recordings.find(r => r.id === btn.dataset.id))));
    grid.querySelectorAll('.view-btn').forEach(btn => btn.addEventListener('click', () => viewRecording(recordings.find(r => r.id === btn.dataset.id))));
    grid.querySelectorAll('.delete-btn').forEach(btn => btn.addEventListener('click', () => deleteRecording(btn.dataset.id)));
    grid.querySelectorAll('.post-btn').forEach(btn => btn.addEventListener('click', () => postRecording(btn.dataset.id, btn.dataset.type)));
    grid.querySelectorAll('.post-all-btn').forEach(btn => btn.addEventListener('click', () => postAll(btn.dataset.id, 'recording')));
}

function playRecording(rec) {
    if (!rec) return;
    const modal = document.getElementById('audioPlayerModal');
    const audioPlayer = document.getElementById('audioPlayer');
    const videoPlayer = document.getElementById('videoPlayer');
    const modalTitle = modal?.querySelector('h3');
    const modalTranscriptSection = document.getElementById('modalTranscriptSection');
    const modalTranscriptText = document.getElementById('modalTranscriptText');
    const isVideo = detectMediaType(rec) === 'video';
    const mediaUrl = getMediaUrl(rec);

    console.log('[Gallery] Opening media item:', rec.id, 'type:', isVideo, 'src:', mediaUrl);
    console.log('[Gallery] Transcript exists:', rec.transcript ? 'yes' : 'no');

    if (modalTitle) modalTitle.textContent = isVideo ? 'Video Player' : 'Audio Player';
    
    if (isVideo && videoPlayer) {
        videoPlayer.style.display = 'block';
        audioPlayer.style.display = 'none';
        videoPlayer.src = mediaUrl;
        modal.classList.add('active');
        videoPlayer.play();
    } else {
        if (videoPlayer) videoPlayer.style.display = 'none';
        audioPlayer.style.display = 'block';
        audioPlayer.src = mediaUrl;
        modal.classList.add('active');
        audioPlayer.play();
    }

    if (modalTranscriptSection) {
        modalTranscriptSection.style.display = 'block';
        if (modalTranscriptText) {
            modalTranscriptText.textContent = rec.transcript || 'No transcript available';
        }
    }

    const closeBtn = document.getElementById('closeModal');
    const closeModal = () => {
        modal.classList.remove('active');
        audioPlayer.pause();
        audioPlayer.src = '';
        if (videoPlayer) { videoPlayer.pause(); videoPlayer.src = ''; }
    };
    if (closeBtn) closeBtn.onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };
}

function viewRecording(rec) {
    if (!rec) return;
    navigateTo('results');
    const tr = document.getElementById('transcriptionResult');
    const sum = document.getElementById('summaryResult');
    if (tr) tr.querySelector('p').textContent = rec.transcript || 'No transcript';
    if (sum) sum.querySelector('p').textContent = rec.summary || 'No summary';
    const captions = document.getElementById('captionsText');
    if (captions && rec.transcript) captions.textContent = rec.transcript;
}

async function deleteRecording(recId) {
    if (!confirm('Delete permanently?')) return;
    try {
        const response = await fetch(`${API_BASE}/recordings/${recId}`, { method: 'DELETE' });
        const data = await response.json();
        if (data.success) {
            recordings = recordings.filter(r => r.id !== recId);
            renderGallery();
            updateDashboard();
            showToast('Deleted');
        }
    } catch(err) {
        recordings = recordings.filter(r => r.id !== recId);
        renderGallery();
        showToast('Deleted locally');
    }
}

function renderNotes() {
    const container = document.getElementById('savedNotes');
    if (!container) return;
    if (notes.length === 0) {
        container.innerHTML = '<div class="empty-notes">No notes saved yet.</div>';
        return;
    }
    container.innerHTML = notes.map(note => `
        <div class="note-item" data-id="${note.id}">
            <h4>${escapeHtml(note.content.substring(0, 50))}...</h4>
            <p>${escapeHtml(note.content)}</p>
            <span class="note-date">${new Date(note.created_at).toLocaleDateString()}</span>
            <div class="note-item-actions">
                <button class="note-edit-btn" data-id="${note.id}">Edit</button>
                <button class="note-post-btn" data-id="${note.id}">Post Note</button>
                <button class="note-delete-btn" data-id="${note.id}">Delete</button>
            </div>
        </div>`).join('');
    container.querySelectorAll('.note-item').forEach(item => {
        item.addEventListener('click', (e) => {
            if (e.target.classList.contains('note-edit-btn') || e.target.classList.contains('note-post-btn') || e.target.classList.contains('note-delete-btn')) return;
            const note = notes.find(n => n.id === item.dataset.id);
            if (note) document.getElementById('noteContent').value = note.content;
        });
    });
    container.querySelectorAll('.note-edit-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const note = notes.find(n => n.id === btn.dataset.id);
            if (note) document.getElementById('noteContent').value = note.content;
        });
    });
    container.querySelectorAll('.note-post-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const note = notes.find(n => n.id === btn.dataset.id);
            if (note) postNote(note.content);
        });
    });
    container.querySelectorAll('.note-delete-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            deleteNote(btn.dataset.id);
        });
    });
}

async function deleteNote(noteId) {
    if (!confirm('Delete this note?')) return;
    try {
        const response = await fetch(`${API_BASE}/notes/${noteId}`, { method: 'DELETE' });
        const data = await response.json();
        if (data.success) {
            notes = notes.filter(n => n.id !== noteId);
            renderNotes();
            showToast('Note deleted');
        } else {
            showToast(data.error || 'Delete failed');
        }
    } catch(err) {
        console.error('Delete note error:', err);
        notes = notes.filter(n => n.id !== noteId);
        renderNotes();
        showToast('Deleted locally');
    }
}

function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    const msg = toast.querySelector('.toast-message');
    if (msg) msg.textContent = message;
    toast.classList.add('active');
    setTimeout(() => toast.classList.remove('active'), 3000);
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

window.addEventListener('beforeunload', () => {
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (audioStream) audioStream.getTracks().forEach(t => t.stop());
});

setInterval(() => loadDataFromBackend(), 30000);

let PUBLIC_BASE_URL = 'http://127.0.0.1:5000';

async function loadPublicBaseUrl() {
    try {
        const response = await fetch(`${API_BASE}/config`);
        const data = await response.json();
        if (data.success && data.config && data.config.publicBaseUrl) {
            PUBLIC_BASE_URL = data.config.publicBaseUrl;
        }
        console.log('[CONFIG] Public Base URL:', PUBLIC_BASE_URL);
    } catch(err) {
        console.log('[CONFIG] Using default Public Base URL');
    }
}

async function postRecording(recordingId, type) {
    const rec = recordings.find(r => r.id === recordingId);
    if (!rec) { showToast('Recording not found'); return; }
    showToast(`Posting ${type}...`);

    const api_url = `${TEACHER_API_CONFIG.apiUrl}${get_items_endpoint()}`;
    const media_url = `${PUBLIC_BASE_URL}/api/media/${rec.filename || rec.id}`;
    const transcript = rec.transcript || '';

    console.log('[POST] Teacher API URL:', api_url);
    console.log('[POST] Media URL:', media_url);
    console.log('[POST] Transcript length:', transcript.length);

    const formData = new FormData();
    if (type === 'video') {
        formData.append('video_url', media_url);
        formData.append('media_url', media_url);
        formData.append('url', media_url);
        formData.append('file_url', media_url);
    } else {
        formData.append('audio_url', media_url);
        formData.append('media_url', media_url);
        formData.append('url', media_url);
        formData.append('file_url', media_url);
    }
    formData.append('transcript', transcript);
    formData.append('caption', transcript);
    formData.append('text', transcript);
    formData.append('description', transcript);
    if (transcript) {
        formData.append('captions', JSON.stringify(generateCaptions(transcript)));
    }

    console.log('[POST] FormData fields: video/audio_url, media_url, url, file_url, transcript, caption, text, description, captions');

    try {
        const response = await fetch(api_url, {
            method: 'POST',
            body: formData
        });

        console.log('[POST] Response status:', response.status);
        const responseText = await response.text();
        console.log('[POST] Response text:', responseText);

        if (response.status === 200 || response.status === 201) {
            showToast(`${type} posted to teacher!`);
        } else {
            showToast(`Teacher API ${response.status}: ${responseText}`);
        }
    } catch(err) {
        console.error('[POST] Error:', err);
        showToast('Post failed: ' + err.message);
    }
}

function generateCaptions(transcript) {
    if (!transcript) return [];
    const sentences = transcript.split(/(?<=[.!?])\s+/).filter(s => s.trim());
    if (!sentences.length) sentences = [transcript];
    let time = 0;
    return sentences.map(s => {
        const dur = Math.max(2, Math.min(s.length / 15, 6));
        const cap = { start: time, end: time + dur, text: s.trim() };
        time += dur + 0.3;
        return cap;
    });
}

async function postText(text, source) {
    showToast('Posting text...');
    try {
        const type = source === 'summary' ? 'summary' : 'original';
        const response = await fetch(`${API_BASE}/post-text`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                original_text: text,
                summary: '',
                type: type,
                language: 'en',
                created_at: new Date().toISOString()
            })
        });
        const data = await response.json();
        if (data.success) {
            showToast(data.message || 'Text posted!');
        } else {
            showToast(data.error || 'Post failed');
        }
    } catch(err) {
        console.error('Post text error:', err);
        showToast('Post failed');
    }
}

async function postNote(content) {
    showToast('Posting note...');
    try {
        const response = await fetch(`${API_BASE}/post-note`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content })
        });
        const data = await response.json();
        if (data.success) {
            showToast(data.message || 'Note posted!');
        } else {
            showToast(data.error || 'Post failed');
        }
    } catch(err) {
        console.error('Post note error:', err);
        showToast('Post failed');
    }
}

async function postGeneratedVoice(ttsItem) {
    showToast('Posting voice...');
    try {
        const response = await fetch(`${API_BASE}/post-voice`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tts_id: ttsItem.id })
        });
        const data = await response.json();
        if (data.success) {
            if (data.is_local_url) {
                showToast('Posted, but media URL is local (teacher cannot access)');
            } else {
                showToast('Voice posted successfully!');
            }
        } else {
            showToast(data.error || 'Post failed');
        }
    } catch(err) {
        console.error('Post voice error:', err);
        showToast('Post failed');
    }
}

async function postAll(id, contentType) {
    showToast('Posting all content...');
    try {
        const payload = { content_type: contentType };
        if (contentType === 'recording') {
            payload.recording_id = id;
        } else if (contentType === 'voice') {
            payload.tts_id = id;
        } else if (contentType === 'note') {
            payload.content = id;
        } else if (contentType === 'text') {
            payload.original_text = id;
            payload.summary = '';
        }

        const response = await fetch(`${API_BASE}/post-all`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await response.json();
        if (data.success) {
            if (data.is_local_url) {
                showToast('Posted, but media URL is local (teacher cannot access)');
            } else {
                showToast(data.message || 'Posted successfully!');
            }
        } else {
            showToast(data.error || 'Post failed');
        }
    } catch(err) {
        console.error('Post all error:', err);
        showToast('Post failed');
    }
}

function initChatAssistant() {
    const chatInput = document.getElementById('chatInput');
    const chatSendBtn = document.getElementById('chatSendBtn');
    const chatMessages = document.getElementById('chatMessages');
    const quickButtons = document.querySelectorAll('.quick-btn');

    if (!chatInput || !chatSendBtn || !chatMessages) return;

    const responses = {
        en: {
            greeting: "Hi! I can help with EchoNote AI. Ask about recording, notes, TTS, or posting.",
            greetingAlt: "Hello! I'm here to help with EchoNote AI.",
            how_record: "Go to Recorder, select audio or video format, then click the record button.",
            how_notes: "Go to Notes, write your text, then click Save.",
            how_tts: "Go to Notes, write text, select a voice, then click Convert to Speech.",
            how_gallery: "Go to Gallery to view all your recordings.",
            how_results: "Go to AI Results to see transcriptions and summaries.",
            how_settings: "Go to Settings to change theme, voice, and preferences.",
            how_post: "Use the Post button on any recording, note, or transcript to share.",
            default: "I can only answer questions about EchoNote AI system. Try asking about recording, notes, TTS, gallery, or settings."
        },
        so: {
            greeting: "Maalin wanagsan! Waad ka caawin Karaa EchoNote AI. Wayad ustubo inaad ku Waydiiso record, notes, TTS, ama posting.",
            greetingAlt: "Hello! Waan joogaa inaa kaaga caavo EchoNote AI.",
            how_record: "Tag Recorder, dooro qaabka audio ama video, kadib u dhau clickka record.",
            how_notes: "Tag Notes, qor textka, kadib u dhau Save.",
            how_tts: "Tag Notes, qor textka, dooro code, kadib u dhau Convert to Speech.",
            how_gallery: "Tag Gallery arag dhamma recordings-kaaga.",
            how_results: "Tag AI Results arag transcriptions iyo summaries.",
            how_settings: "Tag Settings badal theme, code, iyo preferences.",
            how_post: "Isticmal buttonka Post recording, note, ama transcript kasta oo aad rabto inaad wadaagto.",
            default: "Waan ogi karo kaliya su'aalasha ku saabsan systemka EchoNote AI. Isku day inaad Waydiiso recording, notes, TTS, gallery, ama settings."
        },
        ar: {
            greeting: "مرحبا! يمكنني مساعدتك في EchoNote AI. اسأل عن التسجيل أو الملاحظات أو تحويل النص إلى كلام أو النشر.",
            greetingAlt: "أهلاً! أنا هنا لمساعدتك في EchoNote AI.",
            how_record: "اذهب إلى Recorder، اختر تنسيق الصوت أو الفيديو، ثم انقر على زر التسجيل.",
            how_notes: "اذهب إلى Notes، اكتب النص، ثم انقر على Save.",
            how_tts: "اذهب إلى Notes، اكتب النص، اختر صوتًا، ثم انقر على Convert to Speech.",
            how_gallery: "اذهب إلى Gallery لعرض جميع تسجيلاتك.",
            how_results: "اذهب إلى AI Results لعرض النصوص والملخصات.",
            how_settings: "اذهب إلى Settings لتغيير السمة والصوت والتفضيلات.",
            how_post: "استخدم زر النشر على أي تسجيل أو ملاحظة أو نص لمشاركته.",
            default: "يمكنني الإجابة فقط على الأسئلة المتعلقة بنظام EchoNote AI. حاول السؤال عن التسجيل أو الملاحظات أو TTS أو Gallery أو الإعدادات."
        }
    };

    function detectLang(text) {
        const lower = text.toLowerCase();
        if (/[\u0600-\u06FF]/.test(text)) return 'ar';
        if (/^(hi|hello|hey|asc|good|heyya)$/i.test(lower) || /^(maalin|wayan|soo|dhawr)/.test(lower) || /sidee|tahay|see|wanagsan/.test(lower) || /مرحبا|سلام/i.test(text)) {
            if (/[\u0600-\u06FF]/.test(text)) return 'ar';
            if (/^(sidee|tahay|see|wanagsan|maalin|wayan|soo|dhawr|saas)/.test(lower) || lower.includes('tahay')) return 'so';
            return 'en';
        }
        return 'en';
    }

    function getAnswer(text, lang) {
        const lower = text.toLowerCase();
        const r = responses[lang] || responses.en;

        if (/hi|hello|hey|asc|good|heyya|maalin|wayan|soo|dhawr|مرحبا|سلام| salut/i.test(lower) || /sidee tahay|see tahay|wanagsan/i.test(lower)) {
            if (/^(sidee|tahay|see|wanagsan|maalin|wayan|soo|dhawr|saas)/.test(lower) || lower.includes('tahay')) {
                const soLower = lower;
                if (/^(maalin|wayan)$/.test(soLower) || /^(maalin)$/.test(soLower) || /wanagsan/.test(soLower) || /\bmaalin\b/.test(soLower)) return r.greetingAlt;
                return r.greeting;
            }
            if (/[\u0600-\u06FF]/.test(text)) return r.greeting;
            if (/^(maalin|wayan)$/.test(lower) || /^(maalin)$/.test(lower) || /wanagsan/.test(lower) || /\bmaalin\b/.test(lower)) return r.greetingAlt;
            return r.greeting;
        }

        if (/record|recording|recordka|تسجيل/i.test(lower)) return r.how_record;
        if (/note|notes|notka|ملاحظات/i.test(lower)) return r.how_notes;
        if (/speech|tts|convert|text.to.speech|textka|كلام/i.test(lower)) return r.how_tts;
        if (/gallery| recordings| recordingska/i.test(lower)) return r.how_gallery;
        if (/ai.?result|transcription|summary|summaryka/i.test(lower)) return r.how_results;
        if (/settings|preference| theme|color|voice设置/i.test(lower)) return r.how_settings;
        if (/post|share|api|publish|نشر/i.test(lower)) return r.how_post;
        
        return r.default;
    }

    function addMsg(text, isUser) {
        const div = document.createElement('div');
        div.className = 'chat-message ' + (isUser ? 'user' : 'bot');
        div.innerHTML = '<div class="message-content"><p>' + escapeHtml(text) + '</p></div>';
        chatMessages.appendChild(div);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function send() {
        const text = chatInput.value.trim();
        if (!text) return;
        const lang = detectLang(text);
        addMsg(text, true);
        chatInput.value = '';
        setTimeout(() => addMsg(getAnswer(text, lang), false), 500);
    }

    chatSendBtn.addEventListener('click', send);
    chatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') send(); });
    quickButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.dataset.question) {
                chatInput.value = btn.dataset.question;
                send();
            }
        });
    });
}