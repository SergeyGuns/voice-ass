# Delta for Agent Framework

## ADDED Requirements

### Requirement: Agent Interface
All agents SHALL implement the unified `Agent` interface.

#### Scenario: Agent Execution
- GIVEN an agent receives AgentInput
- WHEN `execute()` is called
- THEN it yields AgentEvent stream (thinking, action, result, done)
- AND emits `agent:start` on begin
- AND emits `agent:done` on completion

#### Scenario: Agent Interruption
- GIVEN an agent is executing
- WHEN `stop()` is called
- THEN execution halts within 500ms
- AND `agent:done` is emitted with status 'cancelled'

#### Scenario: Agent Health Check
- GIVEN an agent is registered
- WHEN `health()` is called
- THEN it returns status: 'healthy' | 'degraded' | 'unhealthy'

### Requirement: Orchestrator
The system SHALL provide an Orchestrator that routes requests to appropriate agents.

#### Scenario: Intent Classification
- GIVEN a user request
- WHEN the Orchestrator processes it
- THEN it classifies the intent (file-op, web-query, info-query, complex-task)
- AND selects the appropriate agent
- AND emits `core:orchestrator:route`

#### Scenario: Single Agent Routing
- GIVEN a simple request ("what's the weather")
- WHEN the Orchestrator classifies it
- THEN it routes to Info-Agent directly
- AND emits `agent:start` for Info-Agent

#### Scenario: Multi-Agent Planning
- GIVEN a complex request ("research X and save to file")
- WHEN the Orchestrator classifies it
- THEN it creates a plan with multiple steps
- AND emits `core:orchestrator:plan`
- AND executes steps sequentially
- AND aggregates results

#### Scenario: Clarification Needed
- GIVEN an ambiguous request
- WHEN the Orchestrator cannot classify with >80% confidence
- THEN it emits `agent:needs-human`
- AND asks the user for clarification via `ui:message:out`

### Requirement: Agent Registry
The system SHALL maintain a registry of all available agents.

#### Scenario: Agent Registration
- GIVEN a new agent is implemented
- WHEN it calls `register()`
- THEN it appears in the registry with name, description, capabilities
- AND the Orchestrator can route to it

#### Scenario: Agent Discovery
- GIVEN the Orchestrator needs to find an agent
- WHEN it searches the registry
- THEN it matches by capabilities and intent
- AND returns the best matching agent

### Requirement: Session Manager
The system SHALL manage sessions with lifecycle and context.

#### Scenario: Session Creation
- GIVEN a new user interaction
- WHEN `session:create` is emitted
- THEN a new session is created with unique ID
- AND session file is initialized
- AND default settings are applied

#### Scenario: Session Context Update
- GIVEN an active session
- WHEN context changes (new agent, new skill loaded)
- THEN `session:context:update` is emitted
- AND the session file is updated

#### Scenario: Session Timeout
- GIVEN an idle session (no activity for 30 min)
- WHEN timeout is reached
- THEN `session:timeout` is emitted
- AND session is saved to long-term memory
- AND session status changes to 'idle'

#### Scenario: Session Destroy
- GIVEN a closed session
- WHEN `session:destroy` is emitted
- THEN session memory is consolidated
- AND session file is archived
- AND resources are freed
