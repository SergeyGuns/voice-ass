# Delta for Memory

## ADDED Requirements

### Requirement: Session Memory Storage
The system SHALL store session memory as structured Markdown files. Each session has exactly one memory file.

#### Scenario: New Session File
- GIVEN a new session is created
- WHEN `memory:session:create` is emitted
- THEN a file `memory/sessions/{session-id}.md` is created
- AND it contains session metadata header (id, timestamp, user)
- AND the file is initialized with system context

#### Scenario: Session Append
- GIVEN an active session
- WHEN a new message is exchanged
- THEN the message is appended to the session file with timestamp
- AND the format is: `## [timestamp] role\n\ncontent\n`

### Requirement: Long-term Memory Storage
The system SHALL store long-term memory as topic-based Markdown files.

#### Scenario: Memory Consolidation
- GIVEN a session is closed
- WHEN `memory:longterm:consolidate` is triggered
- THEN Memory-Agent extracts key facts from session
- AND appends them to relevant `memory/longterm/{topic}.md` files
- AND updates the search index

#### Scenario: Memory Search
- GIVEN the Orchestrator emits `memory:longterm:search`
- WHEN Memory-Agent processes the query
- THEN it searches the full-text index
- AND returns top-N relevant fragments with source references
- AND each fragment includes surrounding context (3 lines before/after)

### Requirement: Memory Search Index
The system SHALL maintain a searchable index of all memory files.

#### Scenario: Index Update
- GIVEN a memory file is modified
- WHEN `memory:index:update` is emitted
- THEN the search index is updated within 1 second
- AND the index supports fuzzy matching

#### Scenario: Session Search by Tag
- GIVEN a user asks "what did we discuss about authentication last week"
- WHEN Memory-Agent processes the query
- THEN it searches session headers for topic tags
- AND filters by date range
- AND returns matching session summaries

### Requirement: Memory Context Injection
The system SHALL inject relevant memory fragments into agent context before execution.

#### Scenario: Context Preparation
- GIVEN an agent is about to execute a task
- WHEN the Orchestrator prepares AgentContext
- THEN it searches long-term memory for relevant fragments
- AND includes top fragments in `AgentContext.workingMemory`
- AND marks each fragment with relevance score and source
