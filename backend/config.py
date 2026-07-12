"""
External API Configuration for EchoNote AI
==========================================

This file contains configuration for external teacher/portal API integration.
All values here are loaded from environment variables or defaults.

HOW TO CONFIGURE LATER:
1. Edit this file directly (variables below)
2. Or set environment variables before starting the app
3. Restart the Flask server after changing values

CONFIGURATION VARIABLES:
- TEACHER_API_URL: External API base URL (include /api at end)
  Example: "https://example.com/api"

- TEACHER_API_TOKEN: Authentication token for API calls
  Example: "test-token-123"

- TEACHER_WS_URL: WebSocket URL for live features
  Example: "wss://example.com/ws"

- ENABLE_LIVE_CAPTIONS: Enable real-time captions (true/false)
  Example: false

- PUBLIC_BASE_URL: Public URL for serving media files to external APIs
  Example: "http://127.0.0.1:5000" (local) or "https://your-public-domain.com"

HOW TO RESTART AFTER CHANGING:
1. Stop the Flask server (Ctrl+C in terminal)
2. Start again: python backend/app.py
"""

import os

DEFAULT_TEACHER_API = {
    'enabled': True,
    'apiUrl': 'https://example.com/api',
    'apiToken': 'test-token-123',
    'wsUrl': 'wss://example.com/ws',
    'enableLiveCaptions': False,
    'itemsEndpoint': '/items',
    'publicBaseUrl': 'http://127.0.0.1:5000'
}

def get_config():
    """Load configuration from environment or return defaults"""
    return {
        'enabled': os.environ.get('TEACHER_API_ENABLED', str(DEFAULT_TEACHER_API['enabled'])).lower() == 'true',
        'apiUrl': os.environ.get('TEACHER_API_URL', DEFAULT_TEACHER_API['apiUrl']),
        'apiToken': os.environ.get('TEACHER_API_TOKEN', DEFAULT_TEACHER_API['apiToken']),
        'wsUrl': os.environ.get('TEACHER_WS_URL', DEFAULT_TEACHER_API['wsUrl']),
        'enableLiveCaptions': os.environ.get('ENABLE_LIVE_CAPTIONS', str(DEFAULT_TEACHER_API['enableLiveCaptions'])).lower() == 'true',
        'itemsEndpoint': os.environ.get('TEACHER_ITEMS_ENDPOINT', DEFAULT_TEACHER_API['itemsEndpoint']),
        'publicBaseUrl': os.environ.get('PUBLIC_BASE_URL', DEFAULT_TEACHER_API['publicBaseUrl'])
    }

def is_enabled():
    """Check if external API is enabled"""
    cfg = get_config()
    return cfg.get('enabled', False)

def get_teacher_api_url():
    """Get the external API base URL"""
    cfg = get_config()
    return cfg.get('apiUrl', '')

def get_teacher_api_token():
    """Get the external API token"""
    cfg = get_config()
    return cfg.get('apiToken', '')

def get_teacher_ws_url():
    """Get the WebSocket URL for live features"""
    cfg = get_config()
    return cfg.get('wsUrl', '')

def is_live_captions_enabled():
    """Check if live captions are enabled"""
    cfg = get_config()
    return cfg.get('enableLiveCaptions', False)

def get_items_endpoint():
    """Get the items endpoint for posting"""
    cfg = get_config()
    return cfg.get('itemsEndpoint', '/items')

def get_public_base_url():
    """Get the public base URL for serving media files"""
    cfg = get_config()
    return cfg.get('publicBaseUrl', 'http://127.0.0.1:5000')

def is_local_public_url():
    """Check if PUBLIC_BASE_URL is a local address (127.0.0.1 or localhost)"""
    url = get_public_base_url().lower()
    return '127.0.0.1' in url or 'localhost' in url

def build_media_url(filename):
    """Build full media URL from filename"""
    base_url = get_public_base_url().rstrip('/')
    return f"{base_url}/api/media/{filename}"

TEACHER_API_CONFIG = get_config()