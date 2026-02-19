# Architecture Index

TrashCone is a monorepo with JavaScript and Python implementations sharing the same API surface and data model.

## Components

| File | Description |
|------|-------------|
| [arch_js.md](arch_js.md) | JavaScript implementation — TypeScript, better-sqlite3, Piscina worker pool |
| [arch_py.md](arch_py.md) | Python implementation — Python 3.10+, sqlite3, sentence-transformers |

## Shared Characteristics

- Identical API: `store`, `storeText`, `search`, `delete`, `close`
- Same data model: `documents` + `vectors` tables
- Same embedding interface pattern: inject your own or use built-in
- Single file storage: `vectors.db`

## Implementation Differences

| Aspect | JavaScript | Python |
|--------|------------|--------|
| Threading | Piscina worker pool (required for non-blocking) | Sync core + optional async wrapper |
| SQLite driver | better-sqlite3 | sqlite3 (stdlib) |
| Built-in embedder | @huggingface/transformers | sentence-transformers |
| Package manager | npm/pnpm | pip/poetry |
