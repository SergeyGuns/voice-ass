# voice-ass

Voice Assistant — SDD (Spec-Driven Development) project.

## Quick Start

```bash
# Initialize
npm install

# Run
npm run dev
```

## Spec-driven workflow

This project uses [OpenSpec](https://github.com/Fission-AI/OpenSpec) for spec-driven development.

```bash
# Create a new change
npx @fission-ai/openspec change new <change-name>

# List active changes
npx @fission-ai/openspec list

# Archive completed change
npx @fission-ai/openspec archive <change-name>
```

## Project Structure

- `openspec/specs/` — Source of truth (current system behavior)
- `openspec/changes/` — Active changes (one folder per change)
- `openspec/changes/archive/` — Completed changes (audit trail)
- `openspec/config.yaml` — Project config
