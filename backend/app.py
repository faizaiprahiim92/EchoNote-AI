from flask import Flask, request, jsonify, send_file, send_from_directory, make_response
from flask_cors import CORS
import os
import json
import uuid
import time
import re
import shutil
from datetime import datetime
import logging
import traceback
import whisper
from gtts import gTTS
from config import get_config, is_enabled, get_teacher_api_url, get_teacher_api_token, get_teacher_ws_url, is_live_captions_enabled, get_items_endpoint, get_public_base_url, is_local_public_url, build_media_url

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Load environment variables from .env if exists
ENV_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env')
if os.path.exists(ENV_FILE):
    with open(ENV_FILE) as f:
        for line in f:
            line = line.strip()
            if line and '=' in line and not line.startswith('#'):
                key, value = line.split('=', 1)
                os.environ[key.strip()] = value.strip()
    logger.info("Loaded environment from .env")

# Debug: log the loaded API config
from config import get_config
cfg = get_config()
logger.info(f"[CONFIG] API Enabled: {cfg.get('enabled')}")
logger.info(f"[CONFIG] API URL: {cfg.get('apiUrl')}")
logger.info(f"[CONFIG] Items Endpoint: {cfg.get('itemsEndpoint')}")
logger.info(f"[CONFIG] Full URL: {cfg.get('apiUrl')}{cfg.get('itemsEndpoint')}")
logger.info(f"[CONFIG] Token: {cfg.get('apiToken')[:10]}...")
logger.info(f"[CONFIG] Public Base URL: {cfg.get('publicBaseUrl')}")
if is_local_public_url():
    logger.warning("[CONFIG] WARNING: PUBLIC_BASE_URL is local (127.0.0.1 or localhost). Teacher website will NOT be able to access media files!")
    logger.warning("[CONFIG] WARNING: Set a public URL (e.g., https://your-domain.com) in .env PUBLIC_BASE_URL for external API to work.")

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": "*"}})

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RECORDINGS_FOLDER = os.path.join(BASE_DIR, 'recordings')
CAPTIONS_FOLDER = os.path.join(BASE_DIR, 'captions')
SUMMARIES_FOLDER = os.path.join(BASE_DIR, 'summaries')
TTS_FOLDER = os.path.join(BASE_DIR, 'tts_audio')
SAVED_TTS_FOLDER = os.path.join(BASE_DIR, 'saved_tts')
FRONTEND_DIR = os.path.join(BASE_DIR, '..', 'frontend')
RECORDINGS_DB = os.path.join(BASE_DIR, 'recordings.json')
SAVED_TTS_DB = os.path.join(BASE_DIR, 'saved_tts.json')
NOTES_DB = os.path.join(BASE_DIR, 'notes.json')

for folder in [RECORDINGS_FOLDER, CAPTIONS_FOLDER, SUMMARIES_FOLDER, TTS_FOLDER, SAVED_TTS_FOLDER]:
    os.makedirs(folder, exist_ok=True)

app.config['RECORDINGS_FOLDER'] = RECORDINGS_FOLDER
app.config['CAPTIONS_FOLDER'] = CAPTIONS_FOLDER
app.config['SUMMARIES_FOLDER'] = SUMMARIES_FOLDER
app.config['TTS_FOLDER'] = TTS_FOLDER
app.config['SAVED_TTS_FOLDER'] = SAVED_TTS_FOLDER

recordings = []
saved_tts_outputs = []
notes = []
whisper_model = None

TTS_VOICES = [
    {'id': 'en', 'name': 'English (US)', 'lang': 'en'},
    {'id': 'en-GB', 'name': 'English (UK)', 'lang': 'en'},
    {'id': 'en-au', 'name': 'English (Australia)', 'lang': 'en'},
    {'id': 'ar', 'name': 'Arabic', 'lang': 'ar'},
]

def validate_file(filepath):
    """Check if file exists and is readable"""
    if not filepath or not os.path.exists(filepath):
        return False
    if not os.path.isfile(filepath):
        return False
    if os.path.getsize(filepath) == 0:
        return False
    return True

def cleanup_recordings():
    """Remove broken/invalid recording entries"""
    global recordings
    original_count = len(recordings)
    valid_recordings = []
    
    for rec in recordings:
        filepath = rec.get('filepath', '')
        if validate_file(filepath):
            valid_recordings.append(rec)
        else:
            logger.warning(f"Removing invalid recording: {rec.get('id')} - {filepath}")
            if filepath and os.path.exists(filepath):
                try:
                    os.remove(filepath)
                    logger.info(f"Deleted orphaned file: {filepath}")
                except:
                    pass
    
    recordings = valid_recordings
    removed = original_count - len(recordings)
    if removed > 0:
        save_recordings()
        logger.info(f"Cleaned up {removed} invalid recordings")
    return removed

def cleanup_saved_tts():
    """Remove broken/invalid TTS outputs"""
    global saved_tts_outputs
    original_count = len(saved_tts_outputs)
    valid_outputs = []
    
    for tts in saved_tts_outputs:
        filepath = tts.get('filepath', '')
        if validate_file(filepath):
            valid_outputs.append(tts)
        else:
            logger.warning(f"Removing invalid TTS: {tts.get('id')} - {filepath}")
    
    saved_tts_outputs = valid_outputs
    removed = original_count - len(saved_tts_outputs)
    if removed > 0:
        save_saved_tts()
        logger.info(f"Cleaned up {removed} invalid TTS outputs")
    return removed

def load_recordings():
    global recordings
    if os.path.exists(RECORDINGS_DB):
        try:
            with open(RECORDINGS_DB, 'r', encoding='utf-8') as f:
                recordings = json.load(f)
            logger.info(f"Loaded {len(recordings)} recordings")
        except Exception as e:
            logger.error(f"Error loading recordings: {e}")
            recordings = []

def save_recordings():
    try:
        with open(RECORDINGS_DB, 'w', encoding='utf-8') as f:
            json.dump(recordings, f, indent=4)
        logger.info(f"[SAVE] Recordings saved: {len(recordings)} items")
    except Exception as e:
        logger.error(f"Error saving recordings: {e}")

def load_saved_tts():
    global saved_tts_outputs
    if os.path.exists(SAVED_TTS_DB):
        try:
            with open(SAVED_TTS_DB, 'r', encoding='utf-8') as f:
                saved_tts_outputs = json.load(f)
            logger.info(f"Loaded {len(saved_tts_outputs)} saved TTS outputs")
        except Exception as e:
            logger.error(f"Error loading saved TTS: {e}")
            saved_tts_outputs = []

def save_saved_tts():
    try:
        with open(SAVED_TTS_DB, 'w', encoding='utf-8') as f:
            json.dump(saved_tts_outputs, f, indent=4)
        logger.info(f"[SAVE] TTS outputs saved: {len(saved_tts_outputs)} items")
    except Exception as e:
        logger.error(f"Error saving saved TTS: {e}")

def load_notes():
    global notes
    if os.path.exists(NOTES_DB):
        try:
            with open(NOTES_DB, 'r', encoding='utf-8') as f:
                notes = json.load(f)
            logger.info(f"Loaded {len(notes)} notes")
        except Exception as e:
            logger.error(f"Error loading notes: {e}")
            notes = []

def save_notes():
    try:
        with open(NOTES_DB, 'w', encoding='utf-8') as f:
            json.dump(notes, f, indent=4)
        logger.info(f"[SAVE] Notes saved: {len(notes)} items")
    except Exception as e:
        logger.error(f"Error saving notes: {e}")

logger.info("=" * 50)
logger.info("Starting EchoNote AI - Running startup cleanup...")
load_recordings()
load_saved_tts()
load_notes()
cleanup_recordings()
cleanup_saved_tts()
logger.info(f"After cleanup: {len(recordings)} recordings, {len(saved_tts_outputs)} TTS outputs, {len(notes)} notes")
logger.info("=" * 50)

def check_ffmpeg():
    return shutil.which('ffmpeg') is not None

def detect_media_type(filename, mimetype=None):
    if mimetype:
        mimetype_lower = mimetype.lower()
        if 'audio' in mimetype_lower: return 'audio'
        if 'video' in mimetype_lower: return 'video'
    
    if filename:
        filename_lower = filename.lower()
        audio_exts = ['.webm', '.wav', '.mp3', '.m4a', '.ogg', '.aac', '.flac', '.aiff']
        video_exts = ['.mp4', '.mov', '.avi', '.mkv', '.wmv', '.m4v']
        
        for ext in audio_exts:
            if filename_lower.endswith(ext): return 'audio'
        for ext in video_exts:
            if filename_lower.endswith(ext): return 'video'
        
        if filename_lower.endswith('.webm'):
            return 'audio'
    
    return 'audio'

@app.route('/')
def index():
    return send_from_directory(FRONTEND_DIR, 'index.html')

@app.route('/<path:filename>')
def serve_static(filename):
    return send_from_directory(FRONTEND_DIR, filename)

@app.route('/api/upload-recording', methods=['POST'])
def upload_recording():
    try:
        audio_file = request.files.get('audio')
        video_file = request.files.get('video')
        file = audio_file or video_file
        
        if not file:
            return jsonify({'success': False, 'error': 'No file provided'}), 400

        if file.filename == '':
            return jsonify({'success': False, 'error': 'Empty filename'}), 400

        os.makedirs(RECORDINGS_FOLDER, exist_ok=True)
        
        timestamp = int(time.time() * 1000)
        ext = os.path.splitext(file.filename)[1] if file.filename else '.webm'
        if not ext: ext = '.webm'
        
        filename = f"{uuid.uuid4()}_recording_{timestamp}{ext}"
        filepath = os.path.join(RECORDINGS_FOLDER, filename)
        
        file.save(filepath)
        
        if not validate_file(filepath):
            if os.path.exists(filepath):
                os.remove(filepath)
            return jsonify({'success': False, 'error': 'File save failed'}), 500
        
        media_type = detect_media_type(file.filename, file.content_type)
        
        recording = {
            'id': str(uuid.uuid4()),
            'filename': filename,
            'filepath': filepath,
            'media_type': media_type,
            'created_at': datetime.now().isoformat()
        }

        recordings.append(recording)
        save_recordings()

        return jsonify({
            'success': True, 
            'recording': recording, 
            'media_url': f'/api/media/{recording["id"]}'
        }), 200

    except Exception as e:
        logger.error(f"Upload error: {str(e)}")
        traceback.print_exc()
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/media/<recording_id>')
def get_media(recording_id):
    recording = next((r for r in recordings if r['id'] == recording_id), None)
    if not recording:
        logger.error(f"[MEDIA] Recording not found: {recording_id}")
        return jsonify({'error': 'Recording not found'}), 404

    filepath = recording.get('filepath', '')
    if not validate_file(filepath):
        logger.error(f"[MEDIA] File not found: {filepath}")
        return jsonify({'error': 'File not found or invalid'}), 404

    media_type = recording.get('media_type', 'audio')
    ext = os.path.splitext(filepath)[1].lower()
    filename = recording.get('filename', 'unknown')

    logger.info(f"[MEDIA] Serving: {filename}")
    logger.info(f"[MEDIA] ID: {recording_id}")
    logger.info(f"[MEDIA] Media type: {media_type}")
    logger.info(f"[MEDIA] Extension: {ext}")
    logger.info(f"[MEDIA] Path: {filepath}")

    if media_type == 'video':
        mime = 'video/webm'
    elif ext == '.mp3':
        mime = 'audio/mpeg'
    elif ext == '.wav':
        mime = 'audio/wav'
    else:
        mime = 'audio/webm'

    logger.info(f"[MEDIA] MIME type: {mime}")

    response = make_response(send_file(filepath, mimetype=mime))
    response.headers['Accept-Ranges'] = 'bytes'
    return response

ARABIC_SCRIPT = set('ابتثجحخدذرزسشصضطظعغفقكلمنهويؤئةئءآأ矿产')

def has_arabic_script(text):
    """Check if text contains Arabic script characters (Unicode range U+0600-U+06FF)"""
    if not text:
        return False
    for char in text:
        code = ord(char)
        if 0x0600 <= code <= 0x06FF:
            return True
    return False

def generate_captions(transcript, chunk_duration=3.0):
    """Generate subtitle-style caption chunks from transcript.
    
    Args:
        transcript: Full transcript text
        chunk_duration: Approximate seconds per chunk (default 3 seconds)
    
    Returns:
        List of caption objects with start, end, and text
    """
    if not transcript:
        return []
    
    sentences = re.split(r'(?<=[.!?])\s+', transcript)
    sentences = [s.strip() for s in sentences if s.strip()]
    
    if not sentences:
        sentences = [transcript]
    
    captions = []
    current_time = 0.0
    
    for sentence in sentences:
        estimated_duration = len(sentence) / 30.0
        estimated_duration = max(1.0, min(estimated_duration, chunk_duration * 2))
        end_time = current_time + estimated_duration
        
        captions.append({
            'start': round(current_time, 2),
            'end': round(end_time, 2),
            'text': sentence
        })
        
        current_time = end_time + 0.2
    
    return captions

def transcribe_with_language(filepath, language=None):
    """Transcribe with optional specific language, returns result with detected language"""
    if language:
        result = whisper_model.transcribe(filepath, fp16=False, language=language)
    else:
        result = whisper_model.transcribe(filepath, fp16=False)
    return result

@app.route('/api/speech-to-text', methods=['POST'])
def speech_to_text():
    global whisper_model
    try:
        if not check_ffmpeg():
            return jsonify({'success': False, 'error': 'FFmpeg not found'}), 500

        audio_file = request.files.get('audio')
        if not audio_file:
            return jsonify({'success': False, 'error': 'No audio file provided'}), 400

        os.makedirs(RECORDINGS_FOLDER, exist_ok=True)

        filename = f"{uuid.uuid4()}.webm"
        filepath = os.path.join(RECORDINGS_FOLDER, filename)
        audio_file.save(filepath)

        if not validate_file(filepath):
            return jsonify({'success': False, 'error': 'File save failed'}), 500

        if whisper_model is None:
            try:
                logger.info("Loading Whisper model...")
                whisper_model = whisper.load_model("base")
                logger.info("Whisper model loaded successfully")
            except Exception as e:
                return jsonify({'success': False, 'error': f'Failed to load Whisper: {str(e)}'}), 500

        try:
            result = transcribe_with_language(filepath)
            text = result.get("text", "").strip()
            detected_lang = result.get("language", "en")
            logger.info(f"Initial transcription: lang={detected_lang}, text={text[:50]}...")
        except Exception as e:
            return jsonify({'success': False, 'error': f'Transcription failed: {str(e)}'}), 500

        if not text:
            return jsonify({'success': False, 'error': 'No speech detected'}), 200

        final_text = text
        final_lang = detected_lang

        # Arabic detection: if Arabic script found, FORCE Arabic - no fallback
        if has_arabic_script(text):
            final_lang = 'ar'
            # Still try Arabic specifically for better accuracy
            try:
                result_ar = transcribe_with_language(filepath, language='ar')
                text_ar = result_ar.get("text", "").strip()
                if text_ar:
                    final_text = text_ar
                    logger.info("Using Arabic result (Arabic script detected)")
            except Exception as e:
                logger.warning(f"Arabic transcription failed: {str(e)}, keeping original")
            logger.info(f"Final (Arabic forced): lang={final_lang}, text={final_text[:50]}...")

        # If no Arabic script, keep detected language or default to English
        elif final_lang not in ['en', 'ar']:
            # Unknown language - try English fallback
            try:
                result_en = transcribe_with_language(filepath, language='en')
                text_en = result_en.get("text", "").strip()
                if text_en:
                    final_text = text_en
                    final_lang = 'en'
                    logger.info("Using English result (unknown language fallback)")
            except:
                pass

        logger.info(f"Final transcription: lang={final_lang}, text={final_text[:50]}...")

        lang_names = {'en': 'English', 'ar': 'Arabic'}
        language_name = lang_names.get(final_lang, final_lang)

        return jsonify({
            'success': True, 
            'text': final_text,
            'detected_language': final_lang,
            'language_name': language_name
        })

    except Exception as e:
        logger.error(f"Transcription error: {str(e)}")
        traceback.print_exc()
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/summarize', methods=['POST'])
def summarize():
    try:
        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400
        
        text = data.get('text', '')
        if not text or len(text) < 20:
            return jsonify({'success': False, 'error': 'Text too short to summarize'}), 400

        sentences = [s.strip() for s in re.split(r'[.!?]+', text) if s.strip()]
        
        if len(sentences) <= 2:
            summary = text
        else:
            summary = '. '.join(sentences[:3])
        
        return jsonify({
            'success': True, 
            'summary': summary,
            'original_length': len(text),
            'summary_length': len(summary)
        })

    except Exception as e:
        logger.error(f"Summary error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/tts-voices', methods=['GET'])
def tts_voices():
    return jsonify({'success': True, 'voices': TTS_VOICES})

@app.route('/api/text-to-speech', methods=['POST'])
def tts():
    global saved_tts_outputs
    try:
        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400
        
        text = data.get('text', '')
        if not text:
            return jsonify({'success': False, 'error': 'No text provided'}), 400

        voice = data.get('voice', 'en')
        
        lang = 'en'
        ar_pattern = re.compile(r'[\u0600-\u06FF]')
        if ar_pattern.search(text):
            lang = 'ar'
        if voice in ['ar', 'ar-SA', 'ar-SA']:
            lang = 'ar'
        
        os.makedirs(TTS_FOLDER, exist_ok=True)
        filename = f"{uuid.uuid4()}.mp3"
        filepath = os.path.join(TTS_FOLDER, filename)
        
        try:
            gTTS(text=text, lang=lang, slow=False).save(filepath)
        except Exception as e:
            logger.error(f"TTS error: {str(e)}")
            try:
                gTTS(text=text[:500], lang='en', slow=False).save(filepath)
            except:
                return jsonify({'success': False, 'error': f'TTS generation failed: {str(e)}'}), 500

        if not validate_file(filepath):
            return jsonify({'success': False, 'error': 'TTS file generation failed'}), 500

        tts_output = {
            'id': str(uuid.uuid4()),
            'filename': filename,
            'filepath': filepath,
            'text': text[:100],
            'voice': voice,
            'language': lang,
            'created_at': datetime.now().isoformat()
        }
        
        saved_tts_outputs.append(tts_output)
        save_saved_tts()

        return jsonify({
            'success': True, 
            'tts_output': tts_output,
            'audio_url': f'/api/tts-audio/{tts_output["id"]}'
        })

    except Exception as e:
        logger.error(f"TTS error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/tts-audio/<tts_id>')
def get_tts_audio(tts_id):
    tts_item = next((t for t in saved_tts_outputs if t['id'] == tts_id), None)
    if not tts_item:
        return jsonify({'error': 'TTS output not found'}), 404
    
    filepath = tts_item.get('filepath', '')
    if not validate_file(filepath):
        return jsonify({'error': 'Audio file not found'}), 404
    
    return send_file(filepath, mimetype='audio/mpeg')

@app.route('/api/saved-tts', methods=['GET'])
def get_saved_tts():
    global saved_tts_outputs
    valid_outputs = [t for t in saved_tts_outputs if validate_file(t.get('filepath', ''))]
    if len(valid_outputs) != len(saved_tts_outputs):
        saved_tts_outputs = valid_outputs
        save_saved_tts()
    return jsonify({'success': True, 'tts_outputs': saved_tts_outputs})

@app.route('/api/saved-tts/<tts_id>', methods=['DELETE'])
def delete_saved_tts(tts_id):
    global saved_tts_outputs
    try:
        tts_item = next((t for t in saved_tts_outputs if t['id'] == tts_id), None)
        if not tts_item:
            return jsonify({'success': False, 'error': 'TTS output not found'}), 404
        
        filepath = tts_item.get('filepath', '')
        if filepath and os.path.exists(filepath):
            try:
                os.remove(filepath)
            except Exception as e:
                logger.warning(f"Could not delete TTS file: {str(e)}")
        
        saved_tts_outputs = [t for t in saved_tts_outputs if t['id'] != tts_id]
        save_saved_tts()
        
        return jsonify({'success': True, 'message': 'TTS output deleted'})
    except Exception as e:
        logger.error(f"Delete TTS error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/recordings', methods=['GET'])
def get_recordings():
    global recordings
    valid_recs = [r for r in recordings if validate_file(r.get('filepath', ''))]
    if len(valid_recs) != len(recordings):
        recordings = valid_recs
        save_recordings()
    return jsonify({'recordings': recordings})

@app.route('/api/recordings/<recording_id>', methods=['GET'])
def get_recording(recording_id):
    recording = next((r for r in recordings if r['id'] == recording_id), None)
    if not recording:
        return jsonify({'error': 'Recording not found'}), 404
    filepath = recording.get('filepath', '')
    if not validate_file(filepath):
        return jsonify({'error': 'File not found'}), 404
    return send_file(filepath)

@app.route('/api/recordings/<recording_id>', methods=['DELETE'])
def delete_recording(recording_id):
    global recordings
    try:
        recording = next((r for r in recordings if r['id'] == recording_id), None)
        if not recording:
            return jsonify({'success': False, 'error': 'Recording not found'}), 404

        filepath = recording.get('filepath', '')
        if filepath and os.path.exists(filepath):
            try:
                os.remove(filepath)
            except Exception as e:
                logger.warning(f"Could not delete file: {str(e)}")

        recordings = [r for r in recordings if r['id'] != recording_id]
        save_recordings()

        return jsonify({'success': True, 'message': 'Recording deleted'})
    except Exception as e:
        logger.error(f"Delete error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/recordings/<recording_id>/transcript', methods=['POST'])
def save_transcript(recording_id):
    global recordings
    try:
        recording = next((r for r in recordings if r['id'] == recording_id), None)
        if not recording:
            return jsonify({'success': False, 'error': 'Recording not found'}), 404

        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400

        transcript = data.get('transcript', '').strip()
        detected_language = data.get('detected_language', '')

        recording['transcript'] = transcript
        recording['detected_language'] = detected_language
        recording['transcribed_at'] = datetime.now().isoformat()

        save_recordings()

        return jsonify({'success': True, 'recording': recording})
    except Exception as e:
        logger.error(f"Save transcript error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/post-text', methods=['POST'])
def post_text():
    """Post text content (notes, summaries, original text) to teacher API"""
    try:
        if not is_enabled():
            return jsonify({'success': False, 'error': 'Teacher API not enabled'}), 400

        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400

        original_text = data.get('original_text', '')
        summary = data.get('summary', '')
        text_type = data.get('type', 'text')
        language = data.get('language', 'en')
        created_at = data.get('created_at', datetime.now().isoformat())

        if not original_text:
            return jsonify({'success': False, 'error': 'Original text is required'}), 400

        api_url = get_teacher_api_url() + get_items_endpoint()
        token = get_teacher_api_token()

        logger.info(f"[POST-TEXT] URL: {api_url}")
        logger.info(f"[POST-TEXT] Token: {token[:10]}... enabled: {bool(token)}")
        logger.info(f"[POST-TEXT] Type: {text_type}")

        payload = {
            'name': 'EchoNote AI',
            'text': original_text,
            'description': original_text,
            'type': text_type,
            'language': language,
            'created_at': created_at
        }

        logger.info(f"[POST-TEXT] FULL PAYLOAD: {payload}")

        import requests
        headers = {}
        if token:
            headers['Authorization'] = f'Bearer {token}'
        headers['Content-Type'] = 'application/json'

        response = requests.post(
            api_url,
            json=payload,
            headers=headers,
            timeout=30
        )

        logger.info(f"[POST-TEXT] Response status: {response.status_code}, body: {response.text}")

        if response.status_code in [200, 201]:
            return jsonify({'success': True, 'message': 'Text posted successfully!'})
        else:
            logger.error(f"Teacher API error: {response.status_code} - {response.text}")
            return jsonify({'success': False, 'error': f'API error: {response.status_code}'}), response.status_code

    except Exception as e:
        logger.error(f"Post text error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/post-note', methods=['POST'])
def post_note():
    """Post a note to teacher API"""
    try:
        if not is_enabled():
            return jsonify({'success': False, 'error': 'Teacher API not enabled'}), 400

        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400

        content = data.get('content', '')
        if not content:
            return jsonify({'success': False, 'error': 'Note content is required'}), 400

        api_url = get_teacher_api_url() + get_items_endpoint()
        token = get_teacher_api_token()

        logger.info(f"[POST-NOTE] URL: {api_url}")
        logger.info(f"[POST-NOTE] Token: {token[:10]}... enabled: {bool(token)}")

        payload = {
            'name': 'EchoNote AI',
            'text': content,
            'description': content,
            'type': 'note',
            'language': 'en',
            'created_at': datetime.now().isoformat()
        }

        logger.info(f"[POST-NOTE] FULL PAYLOAD: {payload}")

        import requests
        headers = {}
        if token:
            headers['Authorization'] = f'Bearer {token}'
        headers['Content-Type'] = 'application/json'

        response = requests.post(
            api_url,
            json=payload,
            headers=headers,
            timeout=30
        )

        logger.info(f"[POST-NOTE] Response status: {response.status_code}, body: {response.text}")

        if response.status_code in [200, 201]:
            return jsonify({'success': True, 'message': 'Note posted successfully!'})
        else:
            logger.error(f"Teacher API error: {response.status_code} - {response.text}")
            return jsonify({'success': False, 'error': f'API error: {response.status_code}'}), response.status_code

    except Exception as e:
        logger.error(f"Post note error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/post-media', methods=['POST'])
def post_media():
    """Post audio/video with transcript to teacher API (form-data with media_url, no file upload)"""
    try:
        if not is_enabled():
            return jsonify({'success': False, 'error': 'Teacher API not enabled'}), 400

        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400

        recording_id = data.get('recording_id')
        media_type = data.get('media_type', 'audio')

        recording = next((r for r in recordings if r['id'] == recording_id), None)
        if not recording:
            return jsonify({'success': False, 'error': 'Recording not found'}), 404

        filepath = recording.get('filepath', '')
        if not filepath or not os.path.exists(filepath):
            return jsonify({'success': False, 'error': 'Media file not found'}), 404

        transcript = recording.get('transcript', '')
        language = recording.get('detected_language', 'en')
        created_at = recording.get('created_at', datetime.now().isoformat())
        filename = recording.get('filename', '')

        api_url = get_teacher_api_url() + get_items_endpoint()
        token = get_teacher_api_token()

        media_url = build_media_url(filename)

        captions = generate_captions(transcript)

        payload = {
            'name': 'EchoNote AI',
            'text': transcript,
            'description': transcript,
            'media_url': media_url,
            'video_url': media_url if media_type == 'video' else '',
            'audio_url': media_url if media_type == 'audio' else '',
            'media_type': media_type,
            'captions': captions,
            'language': language,
            'summary': recording.get('summary', ''),
        }

        logger.info("=" * 60)
        logger.info(f"[POST-MEDIA] FULL PAYLOAD: {payload}")
        logger.info("=" * 60)

        import requests
        headers = {}
        if token:
            headers['Authorization'] = f'Bearer {token}'
        headers['Content-Type'] = 'application/json'

        response = requests.post(
            api_url,
            json=payload,
            headers=headers,
            timeout=30
        )

        logger.info(f"[POST-MEDIA] RESPONSE STATUS: {response.status_code}, BODY: {response.text}")
        logger.info("=" * 60)

        if response.status_code in [200, 201]:
            return jsonify({'success': True, 'message': f'{media_type.capitalize()} posted!', 'media_url': media_url})
        else:
            return jsonify({'success': False, 'error': f'API error {response.status_code}', 'details': response.text}), response.status_code

    except Exception as e:
        logger.error(f"Post media error: {str(e)}")
        traceback.print_exc()
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/post-voice', methods=['POST'])
def post_voice():
    """Post generated TTS voice to teacher API (JSON with media_url, no file upload)"""
    try:
        if not is_enabled():
            return jsonify({'success': False, 'error': 'Teacher API not enabled'}), 400

        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400

        tts_id = data.get('tts_id')
        tts_item = next((t for t in saved_tts_outputs if t['id'] == tts_id), None)

        if not tts_item:
            return jsonify({'success': False, 'error': 'TTS output not found'}), 404

        filepath = tts_item.get('filepath', '')
        if not filepath or not os.path.exists(filepath):
            return jsonify({'success': False, 'error': 'Audio file not found'}), 404

        text = tts_item.get('text', '')
        language = tts_item.get('language', 'en')
        created_at = tts_item.get('created_at', datetime.now().isoformat())
        filename = tts_item.get('filename', '')

        api_url = get_teacher_api_url() + get_items_endpoint()
        token = get_teacher_api_token()
        public_base_url = get_public_base_url()
        is_local = is_local_public_url()

        media_url = build_media_url(filename)

        logger.info(f"[POST-VOICE] ====================================")
        logger.info(f"[POST-VOICE] TTS ID: {tts_id}")
        logger.info(f"[POST-VOICE] API URL: {api_url}")
        logger.info(f"[POST-VOICE] File: {filename}")
        logger.info(f"[POST-VOICE] Public Base URL: {public_base_url}")
        logger.info(f"[POST-VOICE] Media URL: {media_url}")
        if is_local:
            logger.warning(f"[POST-VOICE] WARNING: media_url is LOCAL (127.0.0.1/localhost)")
            logger.warning(f"[POST-VOICE] WARNING: Teacher website CANNOT access this file!")
        else:
            logger.info(f"[POST-VOICE] Media URL is PUBLIC (should be accessible)")

        captions = generate_captions(text)

        payload = {
            'name': 'EchoNote AI',
            'text': text,
            'description': text,
            'media_url': media_url,
            'audio_url': media_url,
            'media_type': 'audio',
            'captions': captions,
            'language': language,
            'summary': '',
        }

        logger.info(f"[POST-VOICE] FULL PAYLOAD: {payload}")

        import requests
        headers = {}
        if token:
            headers['Authorization'] = f'Bearer {token}'
        headers['Content-Type'] = 'application/json'

        response = requests.post(
            api_url,
            json=payload,
            headers=headers,
            timeout=30
        )

        logger.info(f"[POST-VOICE] Response status: {response.status_code}, body: {response.text}")
        logger.info(f"[POST-VOICE] ====================================")

        if response.status_code in [200, 201]:
            return jsonify({'success': True, 'message': 'Voice posted successfully!', 'media_url': media_url, 'is_local_url': is_local})
        else:
            logger.error(f"Teacher API error: {response.status_code} - {response.text}")
            return jsonify({'success': False, 'error': f'API error: {response.status_code}', 'is_local_url': is_local}), response.status_code

    except Exception as e:
        logger.error(f"Post voice error: {str(e)}")
        traceback.print_exc()
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/post-all', methods=['POST'])
def post_all():
    """Post all related content together:
    - recording: audio/video + transcript + summary
    - text: original text + summary + voice (if available)
    """
    try:
        if not is_enabled():
            return jsonify({'success': False, 'error': 'Teacher API not enabled'}), 400

        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400

        content_type = data.get('content_type', '')
        recording_id = data.get('recording_id')
        tts_id = data.get('tts_id')

        api_url = get_teacher_api_url() + get_items_endpoint()
        token = get_teacher_api_token()

        logger.info(f"[POST-ALL] URL: {api_url}")
        logger.info(f"[POST-ALL] Content type: {content_type}")

        import requests

        if content_type == 'recording':
            recording = next((r for r in recordings if r['id'] == recording_id), None)
            if not recording:
                return jsonify({'success': False, 'error': 'Recording not found'}), 404

            filepath = recording.get('filepath', '')
            if not filepath or not os.path.exists(filepath):
                return jsonify({'success': False, 'error': 'Media file not found'}), 404

            transcript = recording.get('transcript', '')
            language = recording.get('detected_language', 'en')
            summary = recording.get('summary', '')
            created_at = recording.get('created_at', datetime.now().isoformat())
            media_type = recording.get('media_type', 'audio')
            filename = recording.get('filename', '')

            media_url = build_media_url(filename)
            is_local = is_local_public_url()

            logger.info(f"[POST-ALL] ====================================")
            logger.info(f"[POST-ALL] Type: recording")
            logger.info(f"[POST-ALL] Recording ID: {recording_id}")
            logger.info(f"[POST-ALL] API URL: {api_url}")
            logger.info(f"[POST-ALL] Media URL: {media_url}")
            if is_local:
                logger.warning(f"[POST-ALL] WARNING: media_url is LOCAL")

            captions = generate_captions(transcript)

            payload = {
                'name': 'EchoNote AI',
                'text': transcript,
                'description': transcript,
                'media_url': media_url,
                'video_url': media_url if media_type == 'video' else '',
                'audio_url': media_url if media_type == 'audio' else '',
                'media_type': media_type,
                'captions': captions,
                'language': language,
                'summary': summary,
            }

            logger.info(f"[POST-ALL] FULL PAYLOAD: {payload}")

            headers = {}
            if token:
                headers['Authorization'] = f'Bearer {token}'
            headers['Content-Type'] = 'application/json'

            response = requests.post(
                api_url,
                json=payload,
                headers=headers,
                timeout=30
            )

            logger.info(f"[POST-ALL] Response status: {response.status_code}, body: {response.text}")
            logger.info(f"[POST-ALL] ====================================")

        elif content_type == 'text':
            original_text = data.get('original_text', '')
            summary = data.get('summary', '')
            if not original_text:
                return jsonify({'success': False, 'error': 'Text content is required'}), 400

            payload = {
                'name': 'EchoNote AI',
                'text': original_text,
                'description': original_text,
                'type': 'text',
                'language': 'en',
                'created_at': datetime.now().isoformat()
            }

            logger.info(f"[POST-ALL] FULL PAYLOAD: {payload}")

            headers = {}
            if token:
                headers['Authorization'] = f'Bearer {token}'
            headers['Content-Type'] = 'application/json'

            response = requests.post(
                api_url,
                json=payload,
                headers=headers,
                timeout=30
            )

            logger.info(f"[POST-ALL] Response status: {response.status_code}, body: {response.text}")

        elif content_type == 'note':
            content = data.get('content', '')
            if not content:
                return jsonify({'success': False, 'error': 'Note content is required'}), 400

            payload = {
                'name': 'EchoNote AI',
                'text': content,
                'description': content,
                'type': 'note',
                'language': 'en',
                'created_at': datetime.now().isoformat()
            }

            logger.info(f"[POST-ALL] FULL PAYLOAD: {payload}")

            headers = {}
            if token:
                headers['Authorization'] = f'Bearer {token}'
            headers['Content-Type'] = 'application/json'

            response = requests.post(
                api_url,
                json=payload,
                headers=headers,
                timeout=30
            )

            logger.info(f"[POST-ALL] Response status: {response.status_code}, body: {response.text}")

        elif content_type == 'voice':
            tts_item = next((t for t in saved_tts_outputs if t['id'] == tts_id), None)
            if not tts_item:
                return jsonify({'success': False, 'error': 'TTS not found'}), 404

            filepath = tts_item.get('filepath', '')
            if not filepath or not os.path.exists(filepath):
                return jsonify({'success': False, 'error': 'Audio file not found'}), 404

            text = tts_item.get('text', '')
            language = tts_item.get('language', 'en')
            created_at = tts_item.get('created_at', datetime.now().isoformat())
            filename = tts_item.get('filename', '')

            media_url = build_media_url(filename)
            is_local = is_local_public_url()

            logger.info(f"[POST-ALL] ====================================")
            logger.info(f"[POST-ALL] Type: voice")
            logger.info(f"[POST-ALL] TTS ID: {tts_id}")
            logger.info(f"[POST-ALL] Media URL: {media_url}")
            if is_local:
                logger.warning(f"[POST-ALL] WARNING: media_url is LOCAL")

            captions = generate_captions(text)

            payload = {
                'name': 'EchoNote AI',
                'text': text,
                'description': text,
                'media_url': media_url,
                'audio_url': media_url,
                'media_type': 'audio',
                'captions': captions,
                'language': language,
                'summary': '',
            }

            logger.info(f"[POST-ALL] FULL PAYLOAD: {payload}")

            headers = {}
            if token:
                headers['Authorization'] = f'Bearer {token}'
            headers['Content-Type'] = 'application/json'

            response = requests.post(
                api_url,
                json=payload,
                headers=headers,
                timeout=30
            )

            logger.info(f"[POST-ALL] Response status: {response.status_code}, body: {response.text}")
            logger.info(f"[POST-ALL] ====================================")

        else:
            return jsonify({'success': False, 'error': 'Invalid content type'}), 400

        if response.status_code in [200, 201]:
            return jsonify({'success': True, 'message': f'{content_type} posted successfully!'})
        else:
            logger.error(f"Teacher API error: {response.status_code} - {response.text}")
            return jsonify({'success': False, 'error': f'API error: {response.status_code}'}), response.status_code

    except Exception as e:
        logger.error(f"Post all error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/cleanup', methods=['POST'])
def cleanup():
    global recordings, saved_tts_outputs
    try:
        data = request.get_json() or {}
        
        removed_recs = cleanup_recordings()
        removed_tts = cleanup_saved_tts()
        
        return jsonify({
            'success': True, 
            'message': f'Cleanup complete: {removed_recs} recordings, {removed_tts} TTS outputs removed'
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({
        'status': 'ok',
        'recordings_count': len(recordings),
        'saved_tts_count': len(saved_tts_outputs),
        'notes_count': len(notes),
        'ffmpeg_installed': check_ffmpeg(),
        'teacher_api_enabled': is_enabled()
    })

@app.route('/api/config', methods=['GET'])
def get_api_config():
    """Return external API configuration (without sensitive token)"""
    cfg = get_config()
    default_tokens = ['your-api-token-here', 'test-token-123']
    token = cfg.get('apiToken', '')
    token_set = bool(token) and token not in default_tokens
    return jsonify({
        'success': True,
        'config': {
            'enabled': cfg.get('enabled', False),
            'apiUrl': cfg.get('apiUrl', ''),
            'wsUrl': cfg.get('wsUrl', ''),
            'enableLiveCaptions': cfg.get('enableLiveCaptions', False),
            'itemsEndpoint': cfg.get('itemsEndpoint', '/items'),
            'publicBaseUrl': cfg.get('publicBaseUrl', 'http://127.0.0.1:5000'),
            'tokenSet': token_set
        }
    })

@app.route('/api/notes', methods=['GET'])
def get_notes():
    return jsonify({'success': True, 'notes': notes})

@app.route('/api/notes', methods=['POST'])
def save_note():
    global notes
    try:
        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'error': 'No data provided'}), 400
        
        content = data.get('content', '').strip()
        if not content:
            return jsonify({'success': False, 'error': 'Note content is empty'}), 400
        
        note = {
            'id': str(uuid.uuid4()),
            'content': content,
            'created_at': datetime.now().isoformat()
        }
        
        notes.append(note)
        save_notes()
        
        return jsonify({'success': True, 'note': note})
    except Exception as e:
        logger.error(f"Save note error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/notes/<note_id>', methods=['DELETE'])
def delete_note(note_id):
    global notes
    try:
        note = next((n for n in notes if n['id'] == note_id), None)
        if not note:
            return jsonify({'success': False, 'error': 'Note not found'}), 404
        
        notes = [n for n in notes if n['id'] != note_id]
        save_notes()
        
        return jsonify({'success': True, 'message': 'Note deleted'})
    except Exception as e:
        logger.error(f"Delete note error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500

if __name__ == '__main__':
    print("=" * 50)
    print("EchoNote AI Backend")
    print("=" * 50)
    print(f"Valid recordings: {len(recordings)}")
    print(f"Valid TTS outputs: {len(saved_tts_outputs)}")
    print(f"Saved notes: {len(notes)}")
    print("API: http://127.0.0.1:5000")
    print("=" * 50)
    app.run(debug=True, port=5000, host='0.0.0.0')