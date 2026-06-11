// src/voice/local-backend.ts — Client for local STT/TTS backend

import type { TranscriptionResult } from './types.js';
import { getLogger } from '../core/logger.js';

export interface LocalBackendConfig {
  baseUrl: string; // e.g. http://localhost:3210
}

// STT client for local Whisper backend
export class LocalSTT {
  private baseUrl: string;
  private language: string;

  constructor(config: LocalBackendConfig & { language?: string }) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.language = config.language || 'ru';
  }

  async transcribe(audio: Buffer, mimeType: string = 'audio/webm'): Promise<TranscriptionResult> {
    const log = getLogger();

    // Convert to WAV if needed (backend expects PCM16)
    const wavBuffer = await this.ensureWav(audio, mimeType);

    const formData = new FormData();
    formData.append('audio', new Blob([new Uint8Array(wavBuffer)], { type: 'audio/wav' }), 'audio.wav');
    formData.append('language', this.language);

    const response = await fetch(`${this.baseUrl}/stt`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(60000),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Local STT error: ${response.status} ${error}`);
    }

    const data = await response.json() as any;
    return { text: data.text || '', language: data.language };
  }

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/stt/status`, { signal: AbortSignal.timeout(3000) });
      const data = await res.json() as any;
      return data.loaded === true;
    } catch {
      return false;
    }
  }

  private async ensureWav(audio: Buffer, mimeType: string): Promise<Buffer> {
    // If already WAV, return as-is
    if (mimeType.includes('wav') || audio.slice(0, 4).toString() === 'RIFF') {
      return audio;
    }

    // Use ffmpeg to convert
    const { execSync } = await import('child_process');
    const tmpId = Date.now();
    const inputPath = `/tmp/voice-input-${tmpId}`;
    const outputPath = `/tmp/voice-output-${tmpId}.wav`;

    const fs = await import('fs');
    fs.writeFileSync(inputPath, audio);

    try {
      execSync(
        `ffmpeg -y -i "${inputPath}" -ar 16000 -ac 1 -c:a pcm_s16le "${outputPath}" 2>/dev/null`,
        { timeout: 10000 }
      );
      const result = fs.readFileSync(outputPath);
      fs.unlinkSync(inputPath);
      fs.unlinkSync(outputPath);
      return result;
    } catch {
      // Fallback: return original
      try { fs.unlinkSync(inputPath); } catch {}
      return audio;
    }
  }
}

// TTS client for local Edge TTS backend
export class LocalTTS {
  private baseUrl: string;
  private voice: string;

  constructor(config: LocalBackendConfig & { voice?: string }) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.voice = config.voice || 'en-US-AriaNeural';
  }

  async *synthesize(text: string): AsyncGenerator<{ audio: Buffer; sampleRate: number; isLast: boolean }> {
    const response = await fetch(`${this.baseUrl}/tts/stream?text=${encodeURIComponent(text)}&voice=${this.voice}`, {
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Local TTS error: ${response.status} ${error}`);
    }

    if (!response.body) throw new Error('No TTS response body');

    const reader = response.body.getReader();
    const chunks: Buffer[] = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      chunks.push(chunk);
      yield { audio: chunk, sampleRate: 24000, isLast: false };
    }

    const fullAudio = Buffer.concat(chunks);
    yield { audio: fullAudio, sampleRate: 24000, isLast: true };
  }

  async synthesizeFull(text: string): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of this.synthesize(text)) {
      if (chunk.audio.length > 0) chunks.push(chunk.audio);
    }
    return Buffer.concat(chunks);
  }

  async getVoices(): Promise<Array<{ name: string; gender: string; locale: string }>> {
    const response = await fetch(`${this.baseUrl}/tts/voices`);
    if (!response.ok) return [];
    return await response.json() as any;
  }

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, { signal: AbortSignal.timeout(3000) });
      return res.ok;
    } catch {
      return false;
    }
  }
}
