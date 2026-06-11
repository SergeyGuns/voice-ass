// backend/server.js — Local STT + TTS backend server (Russian + English)

import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { EdgeTTS } from 'node-edge-tts';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());

const OUTPUT_DIR = join(process.cwd(), 'output');
if (!existsSync(OUTPUT_DIR)) mkdirSync(OUTPUT_DIR, { recursive: true });

// ─── TTS (Edge TTS) ─────────────────────────────────────────

// Known Russian voices for Edge TTS
const RUSSIAN_VOICES = [
  { name: 'ru-RU-SvetlanaNeural', gender: 'Female', friendlyName: 'Svetlana (RU)' },
  { name: 'ru-RU-DmitryNeural', gender: 'Male', friendlyName: 'Dmitry (RU)' },
  { name: 'ru-RU-DariyaNeural', gender: 'Female', friendlyName: 'Dariya (RU)' },
  { name: 'ru-RU-YaroslavNeural', gender: 'Male', friendlyName: 'Yaroslav (RU)' },
];

const ENGLISH_VOICES = [
  { name: 'en-US-AriaNeural', gender: 'Female', friendlyName: 'Aria (US)' },
  { name: 'en-US-GuyNeural', gender: 'Male', friendlyName: 'Guy (US)' },
  { name: 'en-US-JennyNeural', gender: 'Female', friendlyName: 'Jenny (US)' },
  { name: 'en-GB-SoniaNeural', gender: 'Female', friendlyName: 'Sonia (UK)' },
];

// List available voices
app.get('/tts/voices', (req, res) => {
  const { lang } = req.query;
  let voices = [...RUSSIAN_VOICES, ...ENGLISH_VOICES];
  if (lang) {
    voices = voices.filter(v => v.name.startsWith(lang + '-'));
  }
  res.json(voices);
});

// TTS synthesize endpoint: POST /tts { text, voice? }
app.post('/tts', async (req, res) => {
  try {
    const { text, voice = 'ru-RU-SvetlanaNeural' } = req.body;
    if (!text) {
      return res.status(400).json({ error: 'No text provided' });
    }

    console.log(`TTS: "${text.slice(0, 50)}..." voice=${voice}`);

    const tts = new EdgeTTS({
      voiceName: voice,
      outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
    });

    const audioBuffer = await tts.ttsPromise(text);
    const outputPath = join(OUTPUT_DIR, `tts-${Date.now()}.mp3`);
    writeFileSync(outputPath, Buffer.from(audioBuffer));

    res.json({
      audioPath: outputPath,
      size: audioBuffer.byteLength,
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
    const { text, voice = 'ru-RU-SvetlanaNeural' } = req.query;
    if (!text) return res.status(400).json({ error: 'No text' });

    const tts = new EdgeTTS({
      voiceName: voice,
      outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
    });

    const audioBuffer = await tts.ttsPromise(text);

    res.setHeader('Content-Type', 'audio/mpeg');
    res.send(Buffer.from(audioBuffer));
  } catch (e) {
    console.error('TTS stream error:', e.message);
    if (!res.headersSent) res.status(500).json({ error: e.message });
  }
});

// ─── STT (Whisper via faster-whisper child process) ─────────

import { spawn } from 'child_process';

// STT endpoint: POST /stt (audio file in 'audio' field)
app.post('/stt', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No audio file' });

    const inputPath = `/tmp/stt-input-${Date.now()}`;
    const language = req.body.language || 'ru';

    writeFileSync(inputPath, req.file.buffer);

    const result = await transcribeLocal(inputPath, language);

    // Cleanup
    try { require('fs').unlinkSync(inputPath); } catch {}
    try { require('fs').unlinkSync(outputPath); } catch {}

    res.json({ text: result, language: detectLanguage(result) });
  } catch (e) {
    console.error('STT error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

async function transcribeLocal(inputPath, language = 'ru') {
  // Try whisper CLI first, then fallback
  const commands = [
    // whisper.cpp with language
    ['whisper-cli', '-l', language, '-m', 'models/ggml-base.bin', '-f', inputPath, '-otxt'],
    // openai-whisper with language
    ['whisper', inputPath, '--language', language, '--model', 'base', '--output_dir', '/tmp'],
  ];

  for (const cmd of commands) {
    try {
      const result = await runCommand(cmd[0], cmd.slice(1), 60000);
      if (result) return result;
    } catch {
      continue;
    }
  }

  throw new Error('No STT engine available. Install whisper-cli or openai-whisper.');
}

function runCommand(cmd, args, timeout) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { timeout });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', d => stdout += d);
    proc.stderr.on('data', d => stderr += d);
    proc.on('close', code => {
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`Exit ${code}: ${stderr}`));
    });
    proc.on('error', reject);
  });
}

function detectLanguage(text) {
  // Simple heuristic: check for Cyrillic characters
  const cyrillic = text.match(/[\u0400-\u04FF]/g);
  if (cyrillic && cyrillic.length > text.length * 0.3) return 'ru';
  return 'en';
}

// STT status
app.get('/stt/status', async (req, res) => {
  // Check if whisper is available
  let sttAvailable = false;
  try {
    await runCommand('whisper-cli', ['--help'], 5000);
    sttAvailable = true;
  } catch {
    try {
      await runCommand('whisper', ['--help'], 5000);
      sttAvailable = true;
    } catch {}
  }
  res.json({ available: sttAvailable, engine: sttAvailable ? 'whisper' : 'none' });
});

// ─── Health ─────────────────────────────────────────────────

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    tts: 'edge-tts',
    ttsVoices: RUSSIAN_VOICES.length + ENGLISH_VOICES.length,
    stt: 'whisper (whisper-cli or openai-whisper)',
    uptime: process.uptime(),
  });
});

// ─── Start ──────────────────────────────────────────────────

const PORT = process.env.PORT || 3210;

app.listen(PORT, () => {
  console.log(`Voice backend running on http://localhost:${PORT}`);
  console.log('');
  console.log('Endpoints:');
  console.log('  GET  /tts/voices   — List TTS voices (?lang=ru or ?lang=en)');
  console.log('  POST /tts          — Synthesize speech ({text, voice?})');
  console.log('  GET  /tts/stream   — Stream TTS audio (?text=...&voice=...)');
  console.log('  POST /stt          — Speech-to-text (multipart, audio field)');
  console.log('  GET  /stt/status   — STT engine status');
  console.log('  GET  /health       — Health check');
  console.log('');
  console.log('Default TTS voice: ru-RU-SvetlanaNeural (RussianFemale)');
  console.log('STT: whisper-cli or whisper with --language ru');
});
