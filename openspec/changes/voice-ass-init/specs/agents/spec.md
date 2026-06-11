# Delta for Agents

## ADDED Requirements

### Requirement: Agent Interface Standardization
All agents SHALL implement the unified `Agent` interface with `execute()`, `stop()`, and `health()` methods. Each agent emits typed events through the EventRouter.

#### Scenario: Agent Registration
- GIVEN a new agent is implemented
- WHEN the agent calls `agent:register` with name, description, capabilities
- THEN the Orchestrator adds it to the available agents registry
- AND the agent appears in `skills:registry:list` results

#### Scenario: Agent Execution
- GIVEN an agent receives an `agent:start` event
- WHEN the agent processes the task
- THEN it emits `agent:progress` events for each step
- AND emits `agent:result` or `agent:error` on completion
- AND emits `agent:done` as the final event

#### Scenario: Agent Interruption
- GIVEN an agent is running (`agent:start` emitted)
- WHEN an `agent:stop` event is received
- THEN the agent SHALL stop execution within 500ms
- AND emit `agent:done` with status 'cancelled'

### Requirement: OS-Agent
The system SHALL provide an OS-Agent for file and system operations. OS-Agent executes commands in an isolated sandbox environment.

#### Scenario: File Operation
- GIVEN a user requests "Create archive of Documents folder"
- WHEN the Orchestrator routes to OS-Agent
- THEN OS-Agent generates a safe command (tar/zip)
- AND executes it in sandbox
- AND returns stdout/stderr via `agent:os:result`

#### Scenario: Destructive Command Prevention
- GIVEN a command that deletes system files
- WHEN OS-Agent validates the command
- THEN it SHALL reject the command
- AND emit `agent:error` with code 'FORBIDDEN_COMMAND'
- AND suggest a safer alternative

### Requirement: Web-Agent
The system SHALL provide a Web-Agent for browser automation using Playwright in headless mode.

#### Scenario: Web Navigation
- GIVEN a user requests "Check weather on gismeteo.ru"
- WHEN the Orchestrator routes to Web-Agent
- THEN Web-Agent opens headless Chrome via Playwright
- AND navigates to the URL
- AND extracts DOM as lightweight markdown/JSON
- AND returns extracted data via `agent:web:extract`

#### Scenario: Web Action
- GIVEN a user requests "Search for X on site Y"
- WHEN Web-Agent is on the target page
- THEN it identifies the search input via DOM analysis
- AND emits `agent:web:action` with click/type commands
- AND extracts results after action completion

### Requirement: Info-Agent
The system SHALL provide an Info-Agent for structured information queries (weather, time, calculations).

#### Scenario: Weather Query
- GIVEN a user requests "What's the weather in Moscow"
- WHEN the Orchestrator routes to Info-Agent
- THEN Info-Agent queries a weather API
- AND returns structured data via `agent:info:response`

### Requirement: Error-Agent
The system SHALL provide a dedicated Error-Agent for centralized error handling, recovery strategies, and circuit breaking.

#### Scenario: LLM Timeout
- GIVEN an LLM request exceeds timeout
- WHEN `core:llm:error` is emitted with code 'TIMEOUT'
- THEN Error-Agent evaluates retry strategy
- AND emits `error:retry` with exponential backoff
- OR emits `core:llm:fallback` to switch provider

#### Scenario: Circuit Breaker
- GIVEN an agent fails 3 consecutive times
- WHEN Error-Agent detects the pattern
- THEN it emits `error:circuit:open` for that agent
- AND routes subsequent requests to fallback
- AND emits `error:circuit:close` after cooldown period

#### Scenario: Unrecoverable Error
- GIVEN an error marked as `recoverable: false`
- WHEN Error-Agent receives it
- THEN it emits `agent:error:fatal`
- AND notifies user via `ui:error:show`
- AND waits for human input via `agent:needs-human`

### Requirement: Memory-Agent
The system SHALL provide a Memory-Agent for managing session and long-term memory.

#### Scenario: Session Persistence
- GIVEN a session is active
- WHEN `memory:session:save` is triggered
- THEN Memory-Agent writes current context to `memory/sessions/{id}.md`
- AND updates the search index

#### Scenario: Long-term Search
- GIVEN the Orchestrator needs historical context
- WHEN `memory:longterm:search` is emitted with a query
- THEN Memory-Agent searches the FTS index
- AND returns relevant fragments ranked by relevance
- AND emits `memory:longterm:read` with results
