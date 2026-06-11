// src/voice/types.ts — Voice pipeline types

export interface AudioConfig {
  sampleRate: number;
  channels: number;
  bitDepth: number;
}

export interface VoicePipelineConfig {
  sttProvider: 'whisper-api' | 'whisper-local' | 'openai';
  ttsProvider: 'openai' | 'elevenlabs';
  sttApiKey?: string;
  sttBaseUrl?: string;
  ttsApiKey?: string;
  ttsBaseUrl?: string;
  ttsVoice?: string;
  language?: string;
}

export interface TranscriptionResult {
  text: string;
  language?: string;
  confidence?: number;
}

export interface TTSChunk {
  audio: Buffer;
  sampleRate: number;
  isLast: boolean;
}

export type VoiceState =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'interrupted'
  | 'error';

export interface VoiceEvent {
  type: 'state' | 'transcription' | 'audio' | 'error';
  payload: unknown;
}
