# Delta for LLM Providers

## ADDED Requirements

### Requirement: LLMProvider Interface
All LLM providers SHALL implement the unified `LLMProvider` interface with `chat()`, `complete()`, `ping()`, and `getModelInfo()` methods.

#### Scenario: Provider Registration
- GIVEN a new provider is configured
- WHEN the provider is instantiated with valid config
- THEN it registers itself in the provider registry
- AND becomes available for the LLM Router

#### Scenario: Chat Streaming
- GIVEN a provider supports streaming
- WHEN `chat()` is called
- THEN it yields `ChatChunk` events: content, tool-call, done, error
- AND the stream is abortable via AbortSignal

#### Scenario: Non-streaming Complete
- GIVEN a provider is called via `complete()`
- WHEN the request finishes
- THEN it returns the full response as a string

#### Scenario: Provider Health Check
- GIVEN a provider is registered
- WHEN `ping()` is called
- THEN it returns true if the provider is reachable within 5s
- AND false otherwise

### Requirement: OpenAI-Compatible Provider
The system SHALL provide a base OpenAI-compatible provider that works with any OpenAI API-compatible endpoint.

#### Scenario: OpenRouter Request
- GIVEN OpenRouter is configured with API key
- WHEN a chat request is made
- THEN it sends to `https://openrouter.ai/api/v1/chat/completions`
- AND includes proper headers (Authorization, HTTP-Referer)

#### Scenario: LM Studio Request
- GIVEN LM Studio is configured with base URL
- WHEN a chat request is made
- THEN it sends to `http://{host}:1234/v1/chat/completions`
- AND handles model unload gracefully (retry with backoff)

#### Scenario: Ollama Request
- GIVEN Ollama is configured
- WHEN a chat request is made
- THEN it sends to `http://localhost:11434/v1/chat/completions`

### Requirement: Provider Fallback Chain
The system SHALL support automatic fallback between providers on failure.

#### Scenario: Primary Provider Timeout
- GIVEN primary provider (e.g., LM Studio) times out
- WHEN the timeout exceeds configured threshold
- THEN the system switches to the next provider in the chain
- AND emits `core:llm:fallback` event

#### Scenario: All Providers Failed
- GIVEN all providers in the chain have failed
- WHEN no fallback is available
- THEN the system emits `core:llm:error` with code 'ALL_PROVIDERS_FAILED'
- AND Error-Agent handles the error

### Requirement: Circuit Breaker per Provider
The system SHALL implement circuit breaker pattern for each provider.

#### Scenario: Circuit Opens
- GIVEN a provider fails 3 consecutive times
- WHEN the failure threshold is reached
- THEN the circuit opens for that provider
- AND subsequent requests skip this provider

#### Scenario: Circuit Closes
- GIVEN a circuit is open for 60 seconds
- WHEN the cooldown period expires
- THEN the circuit enters half-open state
- AND a test request is sent
- AND if successful, circuit closes

### Requirement: Retry with Backoff
The system SHALL retry failed LLM requests with exponential backoff.

#### Scenario: Transient Error
- GIVEN an LLM request fails with 500 or timeout
- WHEN the error is recoverable
- THEN the system retries with backoff: 1s, 2s, 4s, 8s, 16s
- AND max retries = 5
- AND emits `error:retry` for each attempt

#### Scenario: Model Unloaded (LM Studio)
- GIVEN LM Studio returns "Model is unloaded"
- WHEN the error is detected
- THEN the system retries with 10s, 20s, 30s, 40s backoff
- AND emits `core:llm:fallback` if all retries fail
