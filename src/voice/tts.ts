// src/voice/tts.ts — Text-to-Speech provider

import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';
import type { TTSChunk } from './types.js';

export interface TTSProvider {
  synthesize(text: string): AsyncGenerator<TTSChunk>;
  synthesizeFull(text: string): Promise<Buffer>;
}

// OpenAI TTS API
export class OpenAITTS implements TTSProvider {
  private apiKey: string;
  private baseUrl: string;
  private voice: string;
  private model: string;

  constructor(config: { apiKey: string; baseUrl?: string; voice?: string; model?: string }) {
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl || 'https://api.openai.com/v1';
    this.voice = config.voice || 'alloy';
    this.model = config.model || 'tts-1';
  }

  async *synthesize(text: string): AsyncGenerator<TTSChunk> {
    const log = getLogger();
    log.debug({ text: text.slice(0, 50) }, 'TTS: synthesizing');

    // Stream mode
    const response = await fetch(`${this.baseUrl}/audio/speech`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        input: text,
        voice: this.voice,
        response_format: this.baseUrl.includes('openrouter') ? 'mp3' : 'opus',
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`TTS error: ${response.status} ${error}`);
    }

    if (!response.body) {
      throw new Error('No TTS response body');
    }

    const reader = response.body.getReader();
    const chunks: Buffer[] = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      chunks.push(chunk);
      yield { audio: chunk, sampleRate: 24000, isLast: false };
    }

    // Final chunk
    const fullAudio = Buffer.concat(chunks);
    yield { audio: fullAudio, sampleRate: 24000, isLast: true };

    router.emit('voice:output:end', 'TTS', 'system', { size: fullAudio.length });
  }

  async synthesizeFull(text: string): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of this.synthesize(text)) {
      chunks.push(chunk.audio);
    }
    return Buffer.concat(chunks);
  }
}

// ElevenLabs TTS
export class ElevenLabsTTS implements TTSProvider {
  private apiKey: string;
  private voiceId: string;
  private baseUrl: string;

  constructor(config: { apiKey: string; voiceId?: string; baseUrl?: string }) {
    this.apiKey = config.apiKey;
    this.voiceId = config.voiceId || '21m00Tcm4TlvDq8ikWAM'; // Default voice
    this.baseUrl = config.baseUrl || 'https://api.elevenlabs.io/v1';
  }

  async *synthesize(text: string): AsyncGenerator<TTSChunk> {
    const log = getLogger();
    log.debug({ text: text.slice(0, 50) }, 'TTS: ElevenLabs synthesizing');

    const response = await fetch(
      `${this.baseUrl}/text-to-speech/${this.voiceId}/stream`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': this.apiKey,
          'Accept': 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_monolingual_v1',
          voice_settings: { stability: 0.5, similarity_boost: 0.75 },
        }),
        signal: AbortSignal.timeout(30000),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`ElevenLabs TTS error: ${response.status} ${error}`);
    }

    if (!response.body) throw new Error('No TTS response body');

    const reader = response.body.getReader();

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        yield { audio: Buffer.alloc(0), sampleRate: 22050, isLast: true };
        break;
      }
      yield { audio: Buffer.from(value), sampleRate: 22050, isLast: false };
    }

    router.emit('voice:output:end', 'TTS', 'system', {});
  }

  async synthesizeFull(text: string): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of this.synthesize(text)) {
      if (chunk.audio.length > 0) chunks.push(chunk.audio);
    }
    return Buffer.concat(chunks);
  }
}
