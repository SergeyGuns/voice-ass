// src/voice/stt.ts — Speech-to-Text provider

import type { TranscriptionResult, VoicePipelineConfig } from './types.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';
import FormData from 'form-data';
import { randomUUID } from 'node:crypto';

export interface STTProvider {
  transcribe(audio: Buffer, mimeType?: string): Promise<TranscriptionResult>;
}

// OpenAI Whisper API
export class WhisperAPI implements STTProvider {
  private apiKey: string;
  private baseUrl: string;
  private model: string;

  constructor(config: { apiKey: string; baseUrl?: string; model?: string }) {
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl || 'https://api.openai.com/v1';
    this.model = config.model || 'whisper-1';
  }

  async transcribe(audio: Buffer, mimeType: string = 'audio/webm'): Promise<TranscriptionResult> {
    const log = getLogger();
    log.debug({ size: audio.length }, 'STT: transcribing audio');

    const form = new FormData();
    form.append('file', audio, { filename: 'audio.webm', contentType: mimeType });
    form.append('model', this.model);
    form.append('language', 'en');

    const response = await fetch(`${this.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.apiKey}` },
      body: form as any,
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`STT error: ${response.status} ${error}`);
    }

    const data = await response.json() as any;
    return { text: data.text || '', language: data.language };
  }
}

// Local Whisper (whisper.cpp server or similar)
export class WhisperLocal implements STTProvider {
  private baseUrl: string;

  constructor(baseUrl: string = 'http://localhost:8080') {
    this.baseUrl = baseUrl;
  }

  async transcribe(audio: Buffer, mimeType: string = 'audio/wav'): Promise<TranscriptionResult> {
    const log = getLogger();
    log.debug({ size: audio.length }, 'STT: local transcription');

    const form = new FormData();
    form.append('file', audio, { filename: 'audio.wav', contentType: mimeType });

    const response = await fetch(`${this.baseUrl}/inference`, {
      method: 'POST',
      body: form as any,
      signal: AbortSignal.timeout(120000),
    });

    if (!response.ok) {
      throw new Error(`Local STT error: ${response.status}`);
    }

    const data = await response.json() as any;
    return { text: data.text || '' };
  }
}

// OpenRouter Whisper (some models support audio)
export class OpenRouterWhisper implements STTProvider {
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async transcribe(audio: Buffer, mimeType: string = 'audio/webm'): Promise<TranscriptionResult> {
    const log = getLogger();

    // Convert to base64 for OpenRouter
    const base64 = audio.toString('base64');

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: 'openai/whisper-large-v3',
        messages: [],
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!response.ok) {
      throw new Error(`OpenRouter STT error: ${response.status}`);
    }

    const data = await response.json() as any;
    return { text: data.choices?.[0]?.message?.content || '' };
  }
}
