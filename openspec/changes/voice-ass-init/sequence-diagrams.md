# Sequence & Planning Diagrams

## Voice Pipeline Sequence (Happy Path)

```
User          VAD        STT       Router    Orchestrator    LLM        TTS        Speaker
 │              │          │          │          │             │          │            │
 │──speak──────▶│          │          │          │             │          │            │
 │              │──detect──▶│          │          │             │          │            │
 │              │          │──text────▶│          │             │          │            │
 │              │          │          │─route───▶│             │          │            │
 │              │          │          │          │──plan──────▶│          │            │
 │              │          │          │          │──request───▶│          │            │
 │              │          │          │          │             │──stream──▶│            │
 │              │          │          │          │             │──chunk───▶│──audio────▶│
 │              │          │          │          │             │──chunk───▶│──audio────▶│
 │              │          │          │          │             │──done─────▶│──audio────▶│
 │              │          │          │          │◀──done──────│          │            │
 │              │          │          │◀─done───│             │          │            │
 │◀──────────────────────hears response──────────────────────────────────────────────│
```

## Voice Pipeline Sequence (Interruption / Barge-in)

```
User          VAD        Orchestrator    LLM        TTS        Speaker
 │              │          │             │          │            │
 │──speak──────▶│          │             │          │            │
 │              │──text───▶│──request───▶│──stream──▶│──audio───▶│
 │              │          │             │──chunk───▶│──audio───▶│
 │              │          │             │          │            │
 │──"Stop!"────▶│          │             │          │            │
 │              │──detect──▶│             │          │            │
 │              │          │──interrupt──▶│          │            │
 │              │          │             │──stop────▶│──stop─────▶│
 │              │          │◀─cancelled──│          │            │
 │              │          │──new-request▶│          │            │
 │              │          │             │──respond──▶│──audio───▶│
```

## Agent Task Flow (OS-Agent Example)

```
User        Orchestrator    LLM       OS-Agent    Sandbox    Error-Agent
 │              │             │          │           │            │
 │──request────▶│             │          │           │            │
 │              │──route─────▶│          │           │            │
 │              │             │──plan───▶│           │            │
 │              │             │          │──validate─▶│            │
 │              │             │          │◀─ok───────│            │
 │              │             │          │──execute──▶│            │
 │              │             │          │◀─stdout───│            │
 │              │             │          │           │            │
 │              │             │          │──result───▶│            │
 │              │◀─result─────│◀─────────│           │            │
 │◀─response────│             │          │           │            │
```

## Agent Task Flow (Error Recovery)

```
Orchestrator    Agent-A     Error-Agent    Agent-B (fallback)
    │              │              │              │
    │──start──────▶│              │              │
    │              │──error──────▶│              │
    │              │              │──retry──────▶│ (same agent)
    │              │◀─retry───────│              │
    │              │──error──────▶│              │
    │              │              │──fallback───▶│ (different agent)
    │              │              │              │──result───▶
    │◀─result─────────────────────│◀─────────────│
```

## Error Recovery Decision Tree

```
                    error:detected
                         │
                    ┌────┴────┐
                    │recoverable?│
                    └────┬────┘
                    YES  │  NO
                   ┌─────┴─────┐
                   │            │
              ┌────▼────┐  ┌───▼────┐
              │retry < 3?│  │fatal?  │
              └────┬────┘  └───┬────┘
              YES  │  NO   YES │  NO
             ┌─────┴───┐  ┌──┴───┐
             │         │  │      │
        ┌────▼───┐ ┌───▼──┐ ┌───▼────┐ ┌──────┐
        │retry   │ │fall- │ │notify  │ │needs-│
        │w/backoff│ │back  │ │user    │ │human │
        └────┬───┘ └───┬──┘ └───┬────┘ └──┬───┘
             │         │        │         │
             ▼         ▼        ▼         ▼
          success   success   continue   wait for
             │         │        │       user input
             └─────────┴────────┴─────────┘
                         │
                    agent:error:recovered
```

## Planning Flow (Orchestrator)

```
                    user:request
                         │
                    ┌────▼────┐
                    │classify │
                    │intent   │
                    └────┬────┘
                         │
              ┌──────────┼──────────┐
              │          │          │
         ┌────▼───┐ ┌───▼───┐ ┌───▼────┐
         │single  │ │multi- │ │needs   │
         │agent   │ │agent  │ │clarify │
         │task    │ │plan   │ │        │
         └────┬───┘ └───┬───┘ └───┬────┘
              │         │         │
              │    ┌────▼────┐    │
              │    │decompose│    │
              │    │into     │    │
              │    │subtasks │    │
              │    └────┬────┘    │
              │    ┌────┼────┐    │
              │    │    │    │    │
              │  ┌─▼┐ ┌▼─┐ ┌▼─┐  │
              │  │A1│ │A2│ │A3│  │
              │  └─┘ └─┘ └─┘  │
              │    │    │    │    │
              │    └────┼────┘    │
              │         │         │
              ▼         ▼         ▼
           execute   execute   ask user
              │         │         │
              └─────────┴─────────┘
                         │
                    ┌────▼────┐
                    │aggregate│
                    │results  │
                    └────┬────┘
                         │
                    core:orchestrator:done
```

## Multi-Agent Coordination

```
              Orchestrator
              /    |    \
             /     |     \
        ┌───┴──┐ ┌─┴───┐ ┌┴──────┐
        │OS-   │ │Web- │ │Info-  │
        │Agent │ │Agent│ │Agent  │
        └───┬──┘ └─┬───┘ └┬──────┘
            │      │      │
            ▼      ▼      ▼
        ┌───────────────────────┐
        │     EventRouter       │
        │  (shared event bus)   │
        └───────────────────────┘
            ▲      ▲      ▲
            │      │      │
        ┌───┴──┐ ┌─┴───┐ ┌┴──────┐
        │Error-│ │Mem- │ │Skill  │
        │Agent │ │Agent│ │Agents │
        └──────┘ └─────┘ └───────┘
```

## Session Lifecycle

```
                    session:create
                         │
                    ┌────▼────┐
                    │ loading │
                    │ context │
                    └────┬────┘
                         │
                    ┌────▼────┐
              ┌─────│ ACTIVE  │─────┐
              │     └────┬────┘     │
              │          │          │
        ┌─────▼────┐ ┌───▼───┐ ┌───▼─────┐
        │ user     │ │ agent │ │ timeout │
        │ message  │ │ task  │ │ check   │
        └─────┬────┘ └───┬───┘ └───┬─────┘
              │          │         │
              └──────────┼─────────┘
                         │
                    ┌────▼────┐
                    │ process │
                    │ & emit  │
                    └────┬────┘
                         │
                    ┌────▼────┐
                    │  save   │
                    │ session │
                    └────┬────┘
                         │
              ┌──────────┼──────────┐
              │          │          │
        ┌─────▼────┐ ┌───▼───┐ ┌───▼─────┐
        │ continue │ │ close │ │  idle   │
        │ session  │ │       │ │ timeout │
        └──────────┘ └───┬───┘ └─────────┘
                         │
                    ┌────▼────┐
                    │consolidate│
                    │memory   │
                    └────┬────┘
                         │
                    session:destroy
```
