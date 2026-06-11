# Delta for Events

## ADDED Requirements

### Requirement: Event Type Safety
All events SHALL use the typed event system. Event types are defined in the taxonomy and validated at runtime.

#### Scenario: Invalid Event Type
- GIVEN an event with unknown type is emitted
- WHEN the EventRouter receives it
- THEN it logs a warning in DEBUG mode
- AND the event is still delivered (forward compatibility)
- BUT in strict mode, it throws an error

### Requirement: Event Correlation
Related events SHALL be traceable via correlation IDs.

#### Scenario: Request-Response Chain
- GIVEN a user request triggers multiple events
- WHEN events are emitted during processing
- THEN all events share the same `trace.correlationId`
- AND parent-child relationships are tracked via `trace.parentEventId`
- AND the full chain can be reconstructed from logs

### Requirement: Event Persistence in DEBUG
In DEBUG mode, all events SHALL be persisted to a JSONL file for debugging.

#### Scenario: Event Log
- GIVEN the system is running in DEBUG mode
- WHEN any event is emitted
- THEN it is written to `logs/events-{date}.jsonl`
- AND each line contains: id, type, timestamp, source, sessionId, payload
- AND the file rotates daily

### Requirement: Event Filtering
The system SHALL support event filtering for subscribers.

#### Scenario: Agent Subscribes to Specific Events
- GIVEN Error-Agent subscribes to `error:*` and `agent:error`
- WHEN any event is emitted
- THEN Error-Agent receives only matching events
- AND does not receive unrelated events (e.g., `voice:output:chunk`)

### Requirement: Event Backpressure
The system SHALL handle event backpressure when consumers are slow.

#### Scenario: Slow Consumer
- GIVEN an agent processes events slower than they arrive
- WHEN the event queue exceeds 1000 events
- THEN the EventRouter applies backpressure
- AND emits a warning via `log:level:set`
- AND drops non-critical events (keeping errors and control events)
