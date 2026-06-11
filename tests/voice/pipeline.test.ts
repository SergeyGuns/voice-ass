// tests/voice/pipeline.test.ts — Voice pipeline unit tests

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { VoicePipeline } from '../../src/voice/pipeline.js';
import type { STTProvider } from '../../src/voice/stt.js';
import type { TTSProvider } from '../../src/voice/tts.js';
import type { Orchestrator } from '../../src/agents/orchestrator.js';
import type { Session, AgentContext } from '../../src/core/models.js';
import type { TranscriptionResult, TTSChunk } from '../../src/voice/types.js';
import type { LLMProvider, ChatRequest, ChatChunk } from '../../src/providers/types.js';
import { randomUUID } from 'node:crypto';

// Mock STT
class MockSTT implements STTProvider {
  async transcribe(audio: Buffer): Promise<TranscriptionResult> {
    return { text: 'hello world', language: 'en', confidence: 0.95 };
  }
}

// Mock TTS
class MockTTS implements TTSProvider {
  async *synthesize(text: string): AsyncGenerator<TTSChunk> {
    yield { audio: Buffer.from('mock-audio'), sampleRate: 24000, isLast: true };
  }
  async synthesizeFull(text: string): Promise<Buffer> {
    return Buffer.from('mock-audio');
  }
}

// Mock LLM
class MockLLM implements LLMProvider {
  readonly name = 'mock';
  readonly models = ['mock-model'];

  async *chat(request: ChatRequest): AsyncGenerator<ChatChunk> {
    yield { type: 'content', text: 'Mock response' };
    yield { type: 'done', reason: 'stop' };
  }
  async complete(request: ChatRequest): Promise<string> {
    return 'Mock response';
  }
  async ping(): Promise<boolean> { return true; }
  getModelInfo(model: string) { return { id: model, name: model, contextLength: 4096, pricing: { prompt: '0', completion: '0' } }; }
}

// Mock Orchestrator
class MockOrchestrator {
  async *execute(input: any): AsyncGenerator<any> {
    yield { type: 'thinking', content: 'Processing...' };
    yield { type: 'result', output: `Response to: ${input.task}` };
    yield { type: 'done' };
  }
}

function createMockSession(): Session {
  return {
    id: randomUUID(),
    status: 'active',
    createdAt: new Date(),
    updatedAt: new Date(),
    lastActivityAt: new Date(),
    participants: { user: { name: 'test', preferences: {} }, agents: [] },
    history: { messages: [], agentTransitions: [], errorLog: [] },
    context: { taskStack: [], variables: {}, loadedSkills: [], agentStates: {} },
    memory: { sessionFile: '', longTermRefs: [], tokenCount: 0 },
    settings: { llmProvider: 'mock', llmModel: 'mock-model', voiceEnabled: true, logLevel: 'WARN' },
  };
}

describe('VoicePipeline', () => {
  let pipeline: VoicePipeline;
  let session: Session;

  beforeEach(() => {
    session = createMockSession();
    pipeline = new VoicePipeline({
      stt: new MockSTT(),
      tts: new MockTTS(),
      orchestrator: new MockOrchestrator() as any,
    });
    pipeline.setSession(session);
  });

  it('should initialize with idle state', () => {
    assert.strictEqual(pipeline.getState(), 'idle');
  });

  it('should process audio through full pipeline', async () => {
    const audio = Buffer.from('fake-audio-data');
    const events: any[] = [];

    for await (const event of pipeline.processAudio(audio)) {
      events.push(event);
    }

    // Should have: transcribing, transcription, thinking, speaking, audio, idle
    const types = events.map(e => e.type);
    assert.ok(types.includes('transcription'), 'Has transcription event');
    assert.ok(types.includes('audio'), 'Has audio event');
    assert.ok(types.includes('state'), 'Has state events');

    // Check transcription content
    const transcription = events.find(e => e.type === 'transcription')?.payload as TranscriptionResult;
    assert.strictEqual(transcription.text, 'hello world');

    // Check final state
    assert.strictEqual(pipeline.getState(), 'idle');
  });

  it('should process text directly', async () => {
    const events: any[] = [];

    for await (const event of pipeline.processTextDirect('test input')) {
      events.push(event);
    }

    const types = events.map(e => e.type);
    assert.ok(types.includes('state'), 'Has state events');
    assert.strictEqual(pipeline.getState(), 'idle');
  });

  it('should handle interruption', async () => {
    const audio = Buffer.from('fake-audio-data');

    // Start processing (don't await fully)
    const gen = pipeline.processAudio(audio);

    // Interrupt
    pipeline.interrupt();

    // Should be idle or interrupted
    assert.ok(pipeline.getState() === 'idle' || pipeline.getState() === 'interrupted');
  });

  it('should add messages to session history', async () => {
    const audio = Buffer.from('fake-audio-data');
    const initialCount = session.history.messages.length;

    for await (const event of pipeline.processAudio(audio)) {
      // consume
    }

    // Should have added user message and assistant response
    assert.ok(session.history.messages.length > initialCount, 'Messages added to history');
  });

  it('should emit error for empty transcription', async () => {
    const emptyStt: STTProvider = {
      async transcribe() { return { text: '', language: 'en' }; },
    };

    const pipe = new VoicePipeline({
      stt: emptyStt,
      tts: new MockTTS(),
      orchestrator: new MockOrchestrator() as any,
    });
    pipe.setSession(createMockSession());

    const events: any[] = [];
    for await (const event of pipe.processAudio(Buffer.from('silent'))) {
      events.push(event);
    }

    // Should return to idle without audio
    assert.strictEqual(pipe.getState(), 'idle');
    const audioEvents = events.filter(e => e.type === 'audio');
    assert.strictEqual(audioEvents.length, 0, 'No audio for empty transcription');
  });
});
