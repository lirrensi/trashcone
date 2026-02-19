# TrashCone

A zero-config embedded vector database. Store and search vectors with a single file on disk. No Docker, no external services, no setup.

## Installation

### JavaScript / TypeScript

```bash
npm install trashcone-db
# or
pnpm add trashcone-db
```

### Python

```bash
pip install trashcone-db
# With built-in embedder support:
pip install trashcone-db[embedder]
```

## Quick Start

### JavaScript

```javascript
import { TrashCone } from "trashcone-db";

const db = new TrashCone({ dimensions: 384 });

// Store vectors
await db.store("docs", { title: "Hello", url: "/hello" }, vector);

// Search
const results = await db.search("docs", {}, queryVector, { topK: 5 });

// Cleanup
await db.close();
```

### Python

```python
from trashcone import TrashCone, TrashConeConfig

config = TrashConeConfig(dimensions=384)
db = TrashCone(config)

# Store vectors
db.store("docs", {"title": "Hello", "url": "/hello"}, vector)

# Search
results = db.search("docs", {}, query_vector, top_k=5)

# Cleanup
db.close()
```

## Features

- **Namespace-based isolation** - Multiple logical collections in one DB
- **Metadata filtering** - Filter search results by arbitrary JSON fields
- **Optional embedder injection** - Bring your own embedding model, or use built-in
- **Single file storage** - One `.db` file, easy to backup, move, delete
- **Identical API** - Same interface in JavaScript and Python

## Documentation

See [docs/](docs/) for full documentation:
- [product.md](docs/product.md) - What is TrashCone
- [arch_index.md](docs/arch_index.md) - Architecture overview

## Development

This is a monorepo:

```
TrashconeDB/
├── js/      # JavaScript implementation
├── py/      # Python implementation
└── docs/    # Shared documentation
```

### JS Development

```bash
cd js
pnpm install
pnpm run build
pnpm test
```

### Python Development

```bash
cd py
uv pip install -e ".[dev]"
pytest
```

## License

MIT
