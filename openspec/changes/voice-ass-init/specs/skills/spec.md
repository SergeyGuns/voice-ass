# Delta for Skills

## ADDED Requirements

### Requirement: Skills Registry
The system SHALL maintain a registry of all available skills with lazy-loading capability.

#### Scenario: Registry Scan
- GIVEN the system starts
- WHEN the Skills module initializes
- THEN it scans the `skills/` directory
- AND reads each skill's metadata (name, description, triggers)
- AND builds an in-memory registry
- BUT does NOT load skill content (prompts/instructions)

#### Scenario: Skill Match
- GIVEN a user request "search for X on the web"
- WHEN the Orchestrator emits `skills:match`
- THEN the Skills module compares against trigger keywords/patterns
- AND returns matching skills sorted by relevance
- AND emits `skills:match:result` with skill names and relevance scores

#### Scenario: Skill Load
- GIVEN a skill is matched for a request
- WHEN `skills:load` is emitted with skill name
- THEN the skill's SKILL.md content is read from disk
- AND injected into the Orchestrator's context
- AND `skills:loaded` is emitted with token count

### Requirement: Standard Skills Set
The system SHALL include a standard set of skills that are always available.

#### Scenario: Core Skills
- GIVEN the system is running
- WHEN any request is processed
- THEN `core:orchestrate`, `core:memory`, `core:error-handler` are always loaded
- AND they occupy a fixed context budget (max 2000 tokens total)

### Requirement: Skill-based Agents
Some skills SHALL be implemented as standalone agents for context isolation.

#### Scenario: Agent-backed Skill
- GIVEN a skill with `implementation.type: 'agent'`
- WHEN the skill is matched
- THEN the Orchestrator spawns the corresponding agent
- AND the agent runs in isolation with its own context
- AND results are returned to the Orchestrator via `agent:result`

#### Scenario: Hybrid Skill
- GIVEN a skill with `implementation.type: 'hybrid'`
- WHEN the skill is matched
- THEN the prompt template is injected into context
- AND the corresponding agent is available for complex sub-tasks
- AND the Orchestrator decides which mode to use based on task complexity

### Requirement: Skill Hot-reload
The system SHALL support adding new skills without restart.

#### Scenario: New Skill Added
- GIVEN a new skill directory is created in `skills/`
- WHEN `skills:registry:register` is emitted
- THEN the skill is scanned and added to the registry
- AND becomes available for matching immediately
- WITHOUT requiring system restart
