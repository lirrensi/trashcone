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
js/
├── src/
│   ├── index.ts            # Public exports
│   ├── trashcone.ts        # Main TrashCone class
│   ├── trashcone-worker.ts # Worker thread implementation
│   ├── embedder.ts         # Built-in embedder class
│   └── embedder-worker.ts  # Embedder worker thread
├── dist/                   # Compiled JS output (gitignored)
├── package.json
└── tsconfig.json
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

## Built-in Embedder

TrashCone provides an optional `Embedder` class that runs transformers.js in worker threads.

### Usage

```typescript
import { TrashCone, Embedder } from "trashcone-db";

// Default: Xenova/all-MiniLM-L6-v2 (384 dimensions)
const embedder = new Embedder();

const db = new TrashCone({
    dimensions: embedder.getDimensions(),
    embedder
});

// Or with custom model
const embedder = new Embedder({ 
    model: "Snowflake/snowflake-arctic-embed-l-v2.0",
    dtype: "q8"
});

const db = new TrashCone({
    dimensions: embedder.getDimensions(), // 1024
    embedder
});

// Custom model with explicit dimensions
const embedder = new Embedder({
    model: "your-org/your-custom-model",
    dimensions: 768  // override for unknown models
});
```

### Config Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| model | string | `"Xenova/all-MiniLM-L6-v2"` | HuggingFace model ID |
| dtype | string | `"q8"` | Quantization: `fp32`, `fp16`, `q8`, `q4`, `int8` |
| dimensions | number | auto-detected | Override dimensions for custom models |
| maxThreads | number | `2` | Max worker threads |

### Methods

```typescript
embed(text: string): Promise<number[]>  // Embed text to vector
getDimensions(): number                 // Get expected dimensions for model
close(): Promise<void>                  // Shutdown workers
```

### Peer Dependency

The built-in embedder requires `@huggingface/transformers` as an optional peer dependency:

```bash
npm install trashcone-db @huggingface/transformers
```

If not installed, using `Embedder` will throw a clear error message.

### Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      Main Thread                         │
│                                                          │
│   const embedder = new Embedder({ model: "..." })       │
│   await embedder.embed("some text")                     │
│                                                          │
└─────────────────────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────┐    ┌─────────────────────────┐
│   Worker 1              │    │   Worker 2              │
│   @huggingface/         │    │   @huggingface/         │
│   transformers          │    │   transformers          │
│   pipeline()            │    │   pipeline()            │
│   Model cache           │    │   Model cache           │
└─────────────────────────┘    └─────────────────────────┘
```

The embedder workers are separate from the SQLite worker pool, ensuring embedding operations don't block database operations.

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
- `vitest`
