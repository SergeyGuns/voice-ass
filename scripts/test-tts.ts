// scripts/test-tts.ts — Test TTS generation

import { OpenAITTS } from '../src/voice/tts.js';
import { writeFileSync } from 'node:fs';

async function main() {
  const apiKey = process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('No API key. Set OPENROUTER_API_KEY or OPENAI_API_KEY');
    process.exit(1);
  }

  console.log('Testing TTS...');
  const tts = new OpenAITTS({
    apiKey,
    baseUrl: process.env.OPENROUTER_API_KEY ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1',
    voice: 'alloy',
  });

  try {
    const chunks: Buffer[] = [];
    for await (const chunk of tts.synthesize('Hello! This is a voice test from Voice Agent OS.')) {
      if (chunk.audio.length > 0) chunks.push(chunk.audio);
      console.log(`  Chunk: ${chunk.audio.length} bytes, isLast: ${chunk.isLast}`);
    }

    const full = Buffer.concat(chunks);
    console.log(`\nTotal audio: ${full.length} bytes`);

    if (full.length > 0) {
      writeFileSync('/tmp/test-tts-output.opus', full);
      console.log('Saved to /tmp/test-tts-output.opus');
      console.log('TTS GENERATION WORKS');
    } else {
      console.error('No audio data received');
      process.exit(1);
    }
  } catch (error: any) {
    console.error('TTS error:', error.message);
    process.exit(1);
  }
}

main();
