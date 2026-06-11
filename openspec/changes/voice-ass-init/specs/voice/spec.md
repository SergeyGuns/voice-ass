# Delta for Voice Pipeline

## ADDED Requirements

### Requirement: Voice Pipeline Integration
The system SHALL provide a voice pipeline that captures audio, transcribes speech, processes through LLM, and synthesizes response audio.

#### Scenario: Full Voice Loop
- GIVEN the voice pipeline is active
- WHEN user speaks into microphone
- THEN VAD detects speech activity
- AND STT transcribes audio to text
- AND text is sent to Orchestrator
- AND LLM response is streamed to TTS
- AND TTS audio plays through speaker

#### Scenario: Streaming TTS
- GIVEN LLM is generating a response
- WHEN the first sentence is complete
- THEN TTS begins synthesis before LLM finishes
- AND audio playback starts with minimal delay

#### Scenario: Barge-in (Interruption)
- GIVEN assistant is speaking (TTS playing)
- WHEN user begins speaking
- THEN VAD detects new speech
- AND TTS playback stops immediately
- AND pipeline starts processing new input

### Requirement: Transcription (STT)
The system SHALL support speech-to-text transcription.

#### Scenario: Audio Transcription
- GIVEN audio buffer from microphone
- WHEN STT processes the audio
- THEN it returns transcribed text
- AND emits voice:input:transcribed event

#### Scenario: Transcription Error
- GIVEN STT fails (network error, model unavailable)
- WHEN the error occurs
- THEN the system emits error:detected
- AND Error-Agent handles with retry or fallback

### Requirement: Speech Synthesis (TTS)
The system SHALL support text-to-speech synthesis.

#### Scenario: TTS Streaming
- GIVEN text chunks from LLM
- WHEN TTS processes each chunk
- THEN it yields audio buffers
- AND emits voice:output:chunk events

#### Scenario: TTS Provider Fallback
- GIVEN primary TTS provider fails
- WHEN the error is detected
- THEN the system switches to fallback provider
