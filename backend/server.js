// backend/server.js — Local STT + TTS backend server

import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { Whisper } from '@napi-rs/whisper';
import { edgeTTS } from 'node-edge-tts';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());

const MODELS_DIR = join(process.cwd(), 'models');
const OUTPUT_DIR = join(process.cwd(), 'output');

if (!existsSync(MODELS_DIR)) mkdirSync(MODELS_DIR, { recursive: true });
if (!existsSync(OUTPUT_DIR)) mkdirSync(OUTPUT_DIR, { recursive: true });

// ─── STT (Whisper) ──────────────────────────────────────────

let whisper = null;

async function initWhisper() {
  try {
    console.log('Loading Whisper model...');
    // Downloads model automatically on first run (~140MB for tiny, ~750MB for base)
    whisper = new Whisper({
      modelName: 'tiny.en', // tiny.en is fastest, use 'base.en' for better quality
      language: 'en',
    });
    console.log('Whisper model loaded');
  } catch (e) {
    console.error('Whisper init failed:', e.message);
  }
}

// STT endpoint: POST /stt (audio file in 'audio' field)
app.post('/stt', upload.single('audio'), async (req, res) => {
  try {
    if (!whisper) {
      return res.status(503).json({ error: 'Whisper not loaded yet' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No audio file' });
    }

    console.log(`STT: processing ${req.file.size} bytes`);

    // whisper expects 16kHz PCM16 mono
    const result = await whisper.transcribe(req.file.buffer);

    res.json({
      text: result.text,
      language: result.language || 'en',
    });
  } catch (e) {
    console.error('STT error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// STT health check
app.get('/stt/status', (req, res) => {
  res.json({ loaded: !!whisper, model: 'tiny.en' });
});

// ─── TTS (Edge TTS) ─────────────────────────────────────────

// List available voices
app.get('/tts/voices', async (req, res) => {
  try {
    const voices = await edgeTTS.getVoices();
    // Filter English voices
    const enVoices = voices.filter(v => v.Locale.startsWith('en-')).map(v => ({
      name: v.ShortName,
      gender: v.Gender,
      locale: v.Locale,
      friendlyName: v.FriendlyName,
    }));
    res.json(enVoices);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// TTS endpoint: POST /tts { text, voice? }
app.post('/tts', async (req, res) => {
  try {
    const { text, voice = 'en-US-AriaNeural' } = req.body;
    if (!text) {
      return res.status(400).json({ error: 'No text provided' });
    }

    console.log(`TTS: "${text.slice(0, 50)}..." voice=${voice}`);

    const result = await edgeTTS.synthesize(text, voice, {
      format: 'audio-24khz-48kbitrate-mono-mp3',
    });

    const outputPath = join(OUTPUT_DIR, `tts-${Date.now()}.mp3`);
    writeFileSync(outputPath, result.audio);

    res.json({
      audioPath: outputPath,
      size: result.audio.length,
      voice,
    });
  } catch (e) {
    console.error('TTS error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// TTS stream endpoint: GET /tts/stream?text=...&voice=...
app.get('/tts/stream', async (req, res) => {
  try {
    const { text, voice = 'en-US-AriaNeural' } = req.query;
    if (!text) {
      return res.status(400).json({ error: 'No text' });
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Transfer-Encoding', 'chunked');

    const result = await edgeTTS.synthesize(text, voice, {
      format: 'audio-24khz-48kbitrate-mono-mp3',
    });

    res.send(result.audio);
  } catch (e) {
    console.error('TTS stream error:', e.message);
    if (!res.headersSent) {
      res.status(500).json({ error: e.message });
    }
  }
});

// ─── Health ─────────────────────────────────────────────────

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    stt: whisper ? 'loaded' : 'not loaded',
    tts: 'edge-tts',
    uptime: process.uptime(),
  });
});

// ─── Start ──────────────────────────────────────────────────

const PORT = process.env.PORT || 3210;

app.listen(PORT, async () => {
  console.log(`Voice backend running on http://localhost:${PORT}`);
  console.log('Endpoints:');
  console.log('  POST /stt        — Speech-to-text (multipart, audio field)');
  console.log('  GET  /stt/status — STT status');
  console.log('  POST /tts        — Text-to-speech (JSON: {text, voice?})');
  console.log('  GET  /tts/stream — TTS stream (?text=...&voice=...)');
  console.log('  GET  /tts/voices — List available voices');
  console.log('  GET  /health     — Health check');

  // Load Whisper in background
  initWhisper();
});
