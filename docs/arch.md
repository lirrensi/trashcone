# Architecture: TrashCone JS

## Stack

| Component | Choice | Why |
|-----------|--------|-----|
| Database | SQLite (better-sqlite3) | Embedded, zero-config, single file |
| Vector extension | sqlite-vec | Native vector similarity search in SQLite |
| Threading | Piscina (worker pool) | SQLite is sync, workers keep API async |
| Language | TypeScript | Type safety, ESM output |
| Build | tsc only | No bundler, keep it simple |

## File Structure

```
trashcone-db/
├── docs/
│   ├── product.md          # This product definition
│   └── arch.md             # This architecture spec
├── src/
│   ├── index.ts            # Public exports
│   ├── trashcone.ts        # Main TrashCone class
│   └── trashcone-worker.ts # Worker thread implementation
├── dist/                   # Compiled JS output (gitignored)
├── package.json
├── tsconfig.json
└── README.md
```

## Public API

### Types

```typescript
interface TrashConeConfig {
  basePath?: string;      // Default: ./trashcone
  dimensions: number;     // Vector dimensions (required)
  embedder?: Embedder;    // Optional embedding function
}

interface Embedder {
  embed(text: string): Promise<number[]>;
}

interface VectorMetadata {
  [key: string]: any;     // User's metadata fields
}

interface SearchResult {
  score: number;          // Similarity score (lower = more similar for cosine)
  [key: string]: any;     // All metadata fields flattened
}

interface SearchOptions {
  topK?: number;          // Default: 10
}
```

### Class: TrashCone

```typescript
constructor(config: TrashConeConfig)

// Store with pre-computed vector
store(namespace: string, doc: VectorMetadata, vec: number[]): Promise<boolean>

// Store with text (requires embedder, throws if not configured)
storeText(namespace: string, doc: VectorMetadata, text: string): Promise<boolean>

// Search by vector with optional metadata filter
search(namespace: string, where: VectorMetadata, vec: number[], options?: SearchOptions): Promise<SearchResult[]>

// Delete by metadata filter
delete(namespace: string, where: VectorMetadata): Promise<boolean>

// Graceful shutdown
close(): Promise<void>
```

## Data Model

### Table: documents

| Column | Type | Description |
|--------|------|-------------|
| vec_row_id | INTEGER PK AUTO | Synced with vectors rowid |
| namespace | TEXT | Logical collection name |
| doc | TEXT | JSON-encoded metadata |
| created_at | DATETIME | Insertion timestamp |

### Table: vectors (virtual)

| Column | Type | Description |
|--------|------|-------------|
| rowid | INTEGER | Matches documents.vec_row_id |
| embedding | float[N] | N = configured dimensions |

### Indexes

- `idx_namespace` on `documents(namespace)`

## Worker Protocol

Main thread communicates with workers via message passing:

```typescript
interface WorkerMessage {
  action: 'store' | 'search' | 'delete' | 'cleanup';
  basePath: string;
  namespace: string;
  dimensions: number;
  vec?: number[];
  doc?: VectorMetadata;
  where?: VectorMetadata;
  options?: { [key: string]: any };
}
```

Worker thread:
1. Opens/creates SQLite DB on first access
2. Loads sqlite-vec extension
3. Creates tables if not exist
4. Executes requested operation
5. Returns result

## Database Configuration

SQLite pragmas (set on each connection):
- `journal_mode = WAL` - Better concurrency
- `synchronous = NORMAL` - Balance safety/performance
- `busy_timeout = 5000` - Wait up to 5s for locks

## Error Handling

- `store()` returns `{ success: boolean, error?: string }`
- `search()` returns empty array on error
- `delete()` returns `{ success: boolean, deleted: number }`
- All methods catch and log errors internally

## Build & Distribution

```json
{
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "types": "./dist/index.d.ts"
    }
  },
  "files": ["dist"]
}
```

Build command: `tsc`

## Dependencies

Production:
- `better-sqlite3` - SQLite bindings
- `sqlite-vec` - Vector extension
- `piscina` - Worker pool

Dev:
- `typescript`
- `@types/better-sqlite3`
- `@types/node`

## Future: Python Version

Separate package `trashcone-db-py` with identical API surface. Likely using:
- `sqlite3` (stdlib)
- `sqlite-vec` Python bindings
- `threading` or `asyncio` for async interface
