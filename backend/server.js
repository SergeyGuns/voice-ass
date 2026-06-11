// backend/server.js — Local STT + TTS backend server (Russian + English)
// Uses Huggingface models via @xenova/transformers (ONNX, no Python needed)

import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import { pipeline, env } from '@xenova/transformers';

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());

const OUTPUT_DIR = join(process.cwd(), 'output');
const MODELS_DIR = join(process.cwd(), 'models');
if (!existsSync(OUTPUT_DIR)) mkdirSync(OUTPUT_DIR, { recursive: true });
if (!existsSync(MODELS_DIR)) mkdirSync(MODELS_DIR, { recursive: true });

// Configure transformers.js to use local models
env.localModelPath = MODELS_DIR;
env.allowRemoteModels = true;

// ─── STT (Whisper via ONNX) ─────────────────────────────────

let sttPipeline = null;
let sttLoading = false;

const STT_MODEL = 'onnx-community/whisper-base-ru'; // Russian Whisper, ONNX format

async function initSTT() {
  if (sttPipeline || sttLoading) return;
  sttLoading = true;
  try {
    console.log(`Loading STT model: ${STT_MODEL}...`);
    sttPipeline = await pipeline('automatic-speech-recognition', STT_MODEL, {
      cache_dir: MODELS_DIR,
    });
    console.log('STT model loaded');
  } catch (e) {
    console.error('STT load failed:', e.message);
    // Fallback: try English whisper
    try {
      console.log('Trying fallback STT: onnx-community/whisper-tiny-en...');
      sttPipeline = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny-en', {
        cache_dir: MODELS_DIR,
      });
      console.log('Fallback STT loaded (English only)');
    } catch (e2) {
      console.error('Fallback STT also failed:', e2.message);
    }
  } finally {
    sttLoading = false;
  }
}

// STT endpoint: POST /stt (audio file in 'audio' field)
app.post('/stt', upload.single('audio'), async (req, res) => {
  try {
    if (!sttPipeline) {
      return res.status(503).json({ error: 'STT model not loaded yet' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No audio file' });
    }

    console.log(`STT: processing ${req.file.size} bytes`);

    // Convert buffer to Float32Array (16kHz PCM)
    const audioData = await convertToPCM16(req.file.buffer);

    const result = await sttPipeline(audioData, {
      language: req.body.language || 'ru',
      task: 'transcribe',
    });

    res.json({
      text: result.text || '',
      language: req.body.language || 'ru',
    });
  } catch (e) {
    console.error('STT error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// Convert audio buffer to 16kHz PCM Float32Array
async function convertToPCM16(buffer) {
  // Use ffmpeg to convert to 16kHz PCM16 WAV
  const { execSync } = await import('child_process');
  const tmpId = Date.now();
  const inputPath = `/tmp/stt-in-${tmpId}`;
  const outputPath = `/tmp/stt-out-${tmpId}.wav`;

  writeFileSync(inputPath, buffer);

  try {
    execSync(
      `ffmpeg -y -i "${inputPath}" -ar 16000 -ac 1 -c:a pcm_s16le "${outputPath}" -loglevel quiet`,
      { timeout: 10000 }
    );

    const fs = await import('fs');
    const wavBuffer = fs.readFileSync(outputPath);
    // Skip WAV header (44 bytes), convert to Float32
    const pcmData = new Int16Array(wavBuffer.buffer, 44, wavBuffer.length / 2 - 22);
    const floatData = new Float32Array(pcmData.length);
    for (let i = 0; i < pcmData.length; i++) {
      floatData[i] = pcmData[i] / 32768.0;
    }

    // Cleanup
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}

    return floatData;
  } catch (e) {
    // Fallback: return raw buffer as Float32
    console.warn('FFmpeg conversion failed, using raw buffer');
    const floatData = new Float32Array(buffer.length / 2);
    for (let i = 0; i < floatData.length; i++) {
      floatData[i] = (buffer[i * 2] | (buffer[i * 2 + 1] << 8)) / 32768.0;
    }
    return floatData;
  }
}

// STT status
app.get('/stt/status', (req, res) => {
  res.json({
    loaded: !!sttPipeline,
    loading: sttLoading,
    model: STT_MODEL,
  });
});

// ─── TTS (Piper / MMS via ONNX) ─────────────────────────────

let ttsPipeline = null;
let ttsLoading = false;

// Russian TTS models (ONNX format)
const TTS_MODELS = {
  'ru-irina': 'speaches-ai/piper-ru_RU-irina-medium',     // Female Russian
  'ru-ruslan': 'speaches-ai/piper-ru_RU-ruslan-medium',    // Male Russian
  'ru-denis': 'speaches-ai/piper-ru_RU-denis-medium',      // Male Russian
  'ru-dmitri': 'speaches-ai/piper-ru_RU-dmitri-medium',    // Male Russian
  'en-us': 'onnx-community/speecht5_tts',                   // English fallback
};

let currentTtsModel = 'ru-irina';

async function initTTS(modelKey = 'ru-irina') {
  if (ttsPipeline && currentTtsModel === modelKey) return;
  if (ttsLoading) return;
  ttsLoading = true;
  try {
    const modelId = TTS_MODELS[modelKey] || TTS_MODELS['ru-irina'];
    console.log(`Loading TTS model: ${modelId}...`);
    ttsPipeline = await pipeline('text-to-speech', modelId, {
      cache_dir: MODELS_DIR,
      quantized: true, // Use quantized model for faster loading
    });
    currentTtsModel = modelKey;
    console.log(`TTS model loaded: ${modelKey}`);
  } catch (e) {
    console.error('TTS load failed:', e.message);
  } finally {
    ttsLoading = false;
  }
}

// List available TTS voices
app.get('/tts/voices', (req, res) => {
  const voices = [
    { id: 'ru-irina', name: 'Irina', lang: 'ru', gender: 'female', model: TTS_MODELS['ru-irina'] },
    { id: 'ru-ruslan', name: 'Ruslan', lang: 'ru', gender: 'male', model: TTS_MODELS['ru-ruslan'] },
    { id: 'ru-denis', name: 'Denis', lang: 'ru', gender: 'male', model: TTS_MODELS['ru-denis'] },
    { id: 'ru-dmitri', name: 'Dmitri', lang: 'ru', gender: 'male', model: TTS_MODELS['ru-dmitri'] },
    { id: 'en-us', name: 'English (US)', lang: 'en', gender: 'neutral', model: TTS_MODELS['en-us'] },
  ];
  res.json(voices);
});

// TTS synthesize: POST /tts { text, voice? }
app.post('/tts', async (req, res) => {
  try {
    const { text, voice = 'ru-irina' } = req.body;
    if (!text) return res.status(400).json({ error: 'No text' });

    await initTTS(voice);
    if (!ttsPipeline) {
      return res.status(503).json({ error: 'TTS model not loaded' });
    }

    console.log(`TTS: "${text.slice(0, 50)}..." voice=${voice}`);

    const result = await ttsPipeline(text);
    const audioBuffer = Buffer.from(result.audio);

    const outputPath = join(OUTPUT_DIR, `tts-${Date.now()}.wav`);
    writeFileSync(outputPath, audioBuffer);

    res.json({ audioPath: outputPath, size: audioBuffer.length, voice });
  } catch (e) {
    console.error('TTS error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// TTS stream: GET /tts/stream?text=...&voice=...
app.get('/tts/stream', async (req, res) => {
  try {
    const { text, voice = 'ru-irina' } = req.query;
    if (!text) return res.status(400).json({ error: 'No text' });

    await initTTS(voice);
    if (!ttsPipeline) return res.status(503).json({ error: 'TTS not loaded' });

    const result = await ttsPipeline(text);
    const audioBuffer = Buffer.from(result.audio);

    res.setHeader('Content-Type', 'audio/wav');
    res.send(audioBuffer);
  } catch (e) {
    if (!res.headersSent) res.status(500).json({ error: e.message });
  }
});

// ─── Health ─────────────────────────────────────────────────

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    stt: sttPipeline ? 'loaded' : (sttLoading ? 'loading' : 'not loaded'),
    sttModel: STT_MODEL,
    tts: ttsPipeline ? `loaded (${currentTtsModel})` : (ttsLoading ? 'loading' : 'not loaded'),
    ttsVoices: Object.keys(TTS_MODELS).length,
    uptime: process.uptime(),
  });
});

// ─── Start ──────────────────────────────────────────────────

const PORT = process.env.PORT || 3210;

app.listen(PORT, async () => {
  console.log(`Voice backend running on http://localhost:${PORT}`);
  console.log('');
  console.log('Endpoints:');
  console.log('  GET  /tts/voices   — List TTS voices');
  console.log('  POST /tts          — Synthesize ({text, voice?})');
  console.log('  GET  /tts/stream   — Stream TTS (?text=...&voice=...)');
  console.log('  POST /stt          — Speech-to-text (multipart audio)');
  console.log('  GET  /stt/status   — STT status');
  console.log('  GET  /health       — Health check');
  console.log('');
  console.log(`STT model: ${STT_MODEL}`);
  console.log(`TTS voices: ${Object.keys(TTS_MODELS).join(', ')}`);
  console.log('');

  // Load models in background
  initSTT();
  initTTS('ru-irina');
});
