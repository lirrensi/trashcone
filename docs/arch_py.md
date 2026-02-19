# Architecture: TrashCone Python

## Stack

| Component | Choice | Why |
|-----------|--------|-----|
| Database | sqlite3 (stdlib) | Zero external dependency, embedded, single file |
| Vector extension | sqlite-vec | Native vector similarity search in SQLite |
| Threading | Sync core + async wrapper | Python users expect sync to block; async is optional |
| Language | Python 3.10+ | Modern typing, asyncio features |
| Build | hatch or poetry | Standard Python packaging |

## File Structure

```
py/
├── trashcone/
│   ├── __init__.py         # Public exports
│   ├── trashcone.py        # Sync TrashCone class
│   ├── async_trashcone.py  # AsyncTrashCone wrapper
│   └── embedder.py         # Built-in embedder class
├── tests/
│   ├── test_trashcone.py
│   └── test_embedder.py
├── pyproject.toml
└── README.md
```

## Public API

### Types

```python
from typing import Protocol, Any

class TrashConeConfig:
    base_path: str | None      # Default: "./trashcone"
    dimensions: int            # Vector dimensions (required)
    embedder: Embedder | None  # Optional embedding function

class Embedder(Protocol):
    def embed(self, text: str) -> list[float]: ...

VectorMetadata = dict[str, Any]

class SearchResult(dict):
    score: float  # Similarity score (lower = more similar for cosine)
    # All metadata fields flattened as dict keys

class SearchOptions:
    top_k: int  # Default: 10
```

### Class: TrashCone (Sync)

```python
def __init__(self, config: TrashConeConfig)

# Store with pre-computed vector
def store(self, namespace: str, doc: VectorMetadata, vec: list[float]) -> bool

# Store with text (requires embedder, raises if not configured)
def store_text(self, namespace: str, doc: VectorMetadata, text: str) -> bool

# Search by vector with optional metadata filter
def search(
    self, 
    namespace: str, 
    where: VectorMetadata, 
    vec: list[float], 
    options: SearchOptions | None = None
) -> list[SearchResult]

# Delete by metadata filter
def delete(self, namespace: str, where: VectorMetadata) -> bool

# Graceful shutdown (no-op for sync, included for API parity)
def close(self) -> None
```

### Class: AsyncTrashCone

```python
def __init__(self, config: TrashConeConfig)

# All methods are async wrappers around sync implementation
async def store(self, namespace: str, doc: VectorMetadata, vec: list[float]) -> bool
async def store_text(self, namespace: str, doc: VectorMetadata, text: str) -> bool
async def search(...) -> list[SearchResult]
async def delete(self, namespace: str, where: VectorMetadata) -> bool
async def close(self) -> None
```

Implementation: Uses a dedicated single-thread `ThreadPoolExecutor` to wrap sync operations. All SQLite operations run in the same worker thread, ensuring thread safety across all platforms (Windows, Linux, macOS). No code duplication.

## Built-in Embedder

TrashCone provides an optional `Embedder` class using sentence-transformers.

### Usage

```python
from trashcone import TrashCone, Embedder

# Default: all-MiniLM-L6-v2 (384 dimensions)
embedder = Embedder()

db = TrashCone(
    dimensions=embedder.get_dimensions(),
    embedder=embedder
)

# Or with custom model
embedder = Embedder(model="sentence-transformers/all-mpnet-base-v2")
db = TrashCone(
    dimensions=embedder.get_dimensions(),  # 768
    embedder=embedder
)
```

### Config Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| model | str | `"sentence-transformers/all-MiniLM-L6-v2"` | Model name or path |
| device | str | `"cpu"` | Device: `cpu`, `cuda`, `mps` |
| dimensions | int | auto-detected | Override dimensions for custom models |

### Methods

```python
def embed(self, text: str) -> list[float]  # Embed text to vector
def get_dimensions(self) -> int            # Get expected dimensions for model
```

### Optional Dependency

The built-in embedder requires `sentence-transformers` as an optional dependency:

```bash
pip install trashcone-db[embedder]
```

If not installed, using `Embedder` will raise an `ImportError` with a clear message.

## Data Model

Identical to JavaScript implementation.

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

## Database Configuration

SQLite pragmas (set on each connection):
- `journal_mode = WAL` - Better concurrency
- `synchronous = NORMAL` - Balance safety/performance
- `busy_timeout = 5000` - Wait up to 5s for locks

## Error Handling

- `store()` returns `True` on success, `False` on error
- `search()` returns empty list on error
- `delete()` returns `True` on success (even if 0 rows deleted)
- All methods catch and log errors internally

## Build & Distribution

```toml
[project]
name = "trashcone-db"
version = "0.1.0"
requires-python = ">=3.10"

[project.optional-dependencies]
embedder = ["sentence-transformers"]
```

## Dependencies

Production:
- `sqlite-vec` - Vector extension (loads via sqlite3 extension API)

Optional:
- `sentence-transformers` - For built-in embedder
- `numpy` - For vector serialization (used by sqlite-vec)

Dev:
- `pytest`
- `pytest-asyncio`

## Threading Model Rationale

Unlike JavaScript, Python does not have an event loop that blocks on synchronous I/O. The threading model is a choice, not a requirement:

1. **Sync core** - Most Python users expect blocking operations. SQLite is synchronous by nature. Simple and predictable. Works identically on all platforms.

2. **Async wrapper** - For users building async applications (FastAPI, etc.), `AsyncTrashCone` provides an async interface. It uses a dedicated single-thread `ThreadPoolExecutor(max_workers=1)` to ensure all SQLite operations execute in the same thread. This avoids SQLite's thread affinity issues and works identically on Windows, Linux, and macOS.

3. **Why single-thread executor** - SQLite connections have thread affinity: a connection created in Thread A cannot be used in Thread B. By using a single-thread pool, we guarantee all DB operations (including connection creation and cleanup) happen in one consistent thread. This is critical on Windows where file locking is mandatory.
