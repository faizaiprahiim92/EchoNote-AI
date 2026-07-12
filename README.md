# EchoNote - AI-Powered Voice Notes

A production-ready, full-stack AI web application for voice recording, transcription, and note-taking.

## Features

- **Audio & Video Recording**: Record audio or video with your camera and microphone
- **Speech-to-Text**: Convert recorded audio to text in real-time
- **Camera Filters**: Toggle beautiful filters (beauty, cinematic, glow, blur)
- **Text-to-Speech**: Convert your notes to audio
- **Notes System**: Write, edit, and save notes
- **AI Summary**: Generate summaries from transcribed text
- **Gallery**: View and manage your recordings
- **Settings**: Customize theme (dark/light), accent colors, voice options

## Tech Stack

- **Frontend**: HTML, CSS, JavaScript (Vanilla)
- **Backend**: Python with Flask
- **AI**: Speech Recognition (Google), gTTS, Sumy (Summarization)

## Project Structure

```
EchoNote AI/
├── backend/
│   ├── app.py              # Flask application
│   ├── summarizer.py       # Text summarization module
│   ├── requirements.txt    # Python dependencies
│   └── templates/
│       └── index.html      # Frontend entry point
├── frontend/
│   ├── index.html          # Main HTML file
│   ├── styles.css          # Glassmorphism styling
│   └── app.js              # Frontend JavaScript
├── assets/                 # Static assets
└── README.md               # This file
```

## Installation & Setup

### Prerequisites

- Python 3.8+
- A modern web browser (Chrome, Firefox, Edge)
- Webcam and microphone (for recording features)

### Step 1: Install Python Dependencies

Open a terminal/command prompt in the project directory and run:

```bash
cd C:\Users\ilhaan\EchoNote AI\backend
pip install -r requirements.txt
```

### Step 2: Run the Backend Server

```bash
cd C:\Users\ilhaan\EchoNote AI\backend
python app.py
```

The backend will start on `http://localhost:5000`

### Step 3: Open the Frontend

Open your web browser and navigate to:

```
http://localhost:5000
```

## Usage Guide

### Recording

1. Go to the **Recorder** page from the sidebar
2. Grant camera and microphone permissions when prompted
3. Toggle **Filters** ON/OFF to apply visual effects
4. Choose Audio or Video format from the dropdown
5. Click the red record button to start/stop recording

### Transcription

- After recording audio, the transcription appears automatically
- Go to **AI Results** to view and download captions

### Notes

1. Navigate to **Notes** page
2. Type your notes in the text area
3. Click "Save Note" to store it
4. Click "Convert to Speech" to hear your notes

### AI Summary

1. Record audio and get transcription
2. Go to **AI Results** page
3. Click "Generate Summary" to get an AI summary
4. Download summary as text file

### Gallery

- View all your recordings in the **Gallery** section
- Play, delete recordings as needed

### Settings

- Switch between **Dark** and **Light** themes
- Choose **accent colors** (blue, purple, pink, teal, amber)
- Configure **voice type** for text-to-speech

## Troubleshooting

### Camera/Microphone Access Denied

- Make sure you allow browser access to camera and microphone
- Check that no other app is using the camera

### Backend Won't Start

- Ensure Python is installed: `python --version`
- Install dependencies: `pip install -r requirements.txt`
- Check port 5000 is not in use

### Transcription Not Working

- Ensure you're recording clear audio
- Check internet connection (Google Speech API requires internet)

## License

MIT License - Feel free to use and modify for your projects.

---

Built with EchoNote AI - Your Personal Voice Note Assistant
