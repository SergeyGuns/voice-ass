// src/voice/pipeline.ts — Voice pipeline orchestrator

import type { VoicePipelineConfig, VoiceState, TranscriptionResult, TTSChunk } from './types.js';
import type { STTProvider } from './stt.js';
import type { TTSProvider } from './tts.js';
import type { Orchestrator } from '../agents/orchestrator.js';
import type { Session, AgentContext } from '../core/models.js';
import type { LLMRouter } from '../providers/router.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';
import { randomUUID } from 'node:crypto';

export class VoicePipeline {
  private stt: STTProvider;
  private tts: TTSProvider;
  private orchestrator: Orchestrator;
  private llmRouter: LLMRouter | null = null;
  private session: Session | null = null;
  private state: VoiceState = 'idle';
  private currentAbortController: AbortController | null = null;

  constructor(config: {
    stt: STTProvider;
    tts: TTSProvider;
    orchestrator: Orchestrator;
  }) {
    this.stt = config.stt;
    this.tts = config.tts;
    this.orchestrator = config.orchestrator;
  }

  setSession(session: Session) {
    this.session = session;
  }

  setLLMRouter(router: LLMRouter) {
    this.llmRouter = router;
  }

  getState(): VoiceState {
    return this.state;
  }

  /**
   * Process audio buffer through the full pipeline:
   * audio → STT → Orchestrator → TTS → audio output
   */
  async *processAudio(audio: Buffer, mimeType?: string): AsyncGenerator<VoiceEvent> {
    if (!this.session) {
      yield { type: 'error', payload: new Error('No session set') };
      return;
    }

    const sessionId = this.session.id;
    const log = getLogger();

    try {
      // 1. Transcribe
      this.setState('transcribing');
      router.emit('voice:input:ready', 'VoicePipeline', sessionId, { size: audio.length });
      yield { type: 'state', payload: 'transcribing' };

      const transcription = await this.transcribe(audio, mimeType);
      if (!transcription.text.trim()) {
        log.warn('Empty transcription, skipping');
        this.setState('idle');
        return;
      }

      log.info({ text: transcription.text }, 'Transcribed');
      router.emit('voice:input:transcribed', 'VoicePipeline', sessionId, {
        text: transcription.text,
      });
      yield { type: 'transcription', payload: transcription };

      // 2. Process through Orchestrator
      this.setState('thinking');
      yield { type: 'state', payload: 'thinking' };

      const responseText = await this.processText(transcription.text);

      if (!responseText) {
        log.warn('Empty response from orchestrator');
        this.setState('idle');
        return;
      }

      log.info({ response: responseText.slice(0, 100) }, 'LLM response');

      // 3. Synthesize response
      this.setState('speaking');
      router.emit('voice:output:start', 'VoicePipeline', sessionId, {});
      yield { type: 'state', payload: 'speaking' };

      const audioChunks: Buffer[] = [];
      for await (const chunk of this.tts.synthesize(responseText)) {
        if (chunk.audio.length > 0) {
          audioChunks.push(chunk.audio);
          yield { type: 'audio', payload: chunk.audio };
        }
        router.emit('voice:output:chunk', 'VoicePipeline', sessionId, {
          size: chunk.audio.length,
          isLast: chunk.isLast,
        });
        if (chunk.isLast) break;
      }

      const fullAudio = Buffer.concat(audioChunks);
      router.emit('voice:output:end', 'VoicePipeline', sessionId, {
        size: fullAudio.length,
      });

      // 4. Return to idle
      this.setState('idle');
      yield { type: 'state', payload: 'idle' };

    } catch (error: any) {
      log.error({ error: error.message }, 'Voice pipeline error');
      this.setState('error');
      router.emit('error:detected', 'VoicePipeline', sessionId, {
        code: 'VOICE_PIPELINE_ERROR',
        message: error.message,
        source: 'VoicePipeline',
      });
      yield { type: 'error', payload: error };
    }
  }

  /**
   * Process text directly (bypass STT)
   */
  async *processTextDirect(text: string): AsyncGenerator<VoiceEvent> {
    if (!this.session) {
      yield { type: 'error', payload: new Error('No session set') };
      return;
    }

    try {
      this.setState('thinking');
      yield { type: 'state', payload: 'thinking' };

      const response = await this.processText(text);

      if (response) {
        this.setState('speaking');
        router.emit('voice:output:start', 'VoicePipeline', this.session.id, {});
        yield { type: 'state', payload: 'speaking' };

        for await (const chunk of this.tts.synthesize(response)) {
          if (chunk.audio.length > 0) {
            yield { type: 'audio', payload: chunk.audio };
          }
          router.emit('voice:output:chunk', 'VoicePipeline', this.session!.id, {
            size: chunk.audio.length,
            isLast: chunk.isLast,
          });
          if (chunk.isLast) break;
        }

        router.emit('voice:output:end', 'VoicePipeline', this.session.id, {});
      }

      this.setState('idle');
      yield { type: 'state', payload: 'idle' };

    } catch (error: any) {
      this.setState('error');
      yield { type: 'error', payload: error };
    }
  }

  /**
   * Interrupt current playback
   */
  interrupt(): void {
    if (this.currentAbortController) {
      this.currentAbortController.abort();
      this.currentAbortController = null;
    }
    if (this.state === 'speaking') {
      this.setState('interrupted');
      router.emit('voice:interrupt', 'VoicePipeline', this.session?.id || 'unknown', {});
      this.setState('idle');
    }
  }

  private async transcribe(audio: Buffer, mimeType?: string): Promise<TranscriptionResult> {
    try {
      return await this.stt.transcribe(audio, mimeType);
    } catch (error: any) {
      // Retry once
      getLogger().warn({ error: error.message }, 'STT retry');
      await new Promise(r => setTimeout(r, 1000));
      return await this.stt.transcribe(audio, mimeType);
    }
  }

  private async processText(text: string): Promise<string> {
    if (!this.session) return '';

    const input = {
      taskId: randomUUID(),
      task: text,
      context: {
        session: this.session,
        request: {
          id: randomUUID(),
          sessionId: this.session.id,
          timestamp: new Date(),
          source: 'voice' as const,
          content: { text },
          contextSnapshot: {
            activeAgent: undefined,
            memoryTokens: 0,
            skillsLoaded: [],
          },
        },
        workingMemory: [],
        availableSkills: [],
        constraints: {
          maxSteps: 10,
          timeoutMs: 120000,
          maxTokens: 2048,
          allowedActions: [],
        },
        execution: {
          stepCount: 0,
          startTime: new Date(),
          childTaskIds: [],
        },
      } as AgentContext,
      sessionId: this.session.id,
    };

    let result = '';
    let lastAgentEvent = '';

    for await (const event of this.orchestrator.execute(input)) {
      if (event.type === 'thinking') {
        lastAgentEvent = event.content;
      }
      if (event.type === 'result') {
        result = String(event.output || '');
      }
      if (event.type === 'error') {
        result = `Error: ${event.message}`;
        break;
      }
      if (event.type === 'needs-human') {
        result = "I'm not sure how to help with that. Could you rephrase?";
        break;
      }
    }

    // Add to session history
    this.session.history.messages.push({
      id: randomUUID(),
      role: 'user',
      content: text,
      timestamp: new Date(),
    });
    if (result) {
      this.session.history.messages.push({
        id: randomUUID(),
        role: 'assistant',
        content: result,
        timestamp: new Date(),
      });
    }

    return result;
  }

  private setState(state: VoiceState): void {
    this.state = state;
    getLogger().debug({ state }, 'Voice state changed');
  }
}

interface VoiceEvent {
  type: 'state' | 'transcription' | 'audio' | 'error';
  payload: unknown;
}

export type { VoiceEvent };
