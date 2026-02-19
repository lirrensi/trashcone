# TrashCone 🗑️

> Because sometimes you just need vectors stored **now**, not after configuring Kubernetes.

A zero-config embedded vector database. Store and search vectors with a single file on disk. No Docker, no external services, no PhD in distributed systems required.

## Why TrashCone?

Remember when you just wanted to **try** vector search? Then you discovered:
- 🐙 **Pinecone**: "Just sign up, get an API key, configure the client, manage quotas, oh and here's your bill"
- 🐘 **PostgreSQL + pgvector**: "Just install Postgres, configure the extension, tune your memory, manage connections..."
- 🐳 **Everything else**: "Just deploy this 5-service architecture with Redis, Docker Compose, and a prayer"

**TrashCone says: nope.** 

```bash
# Install directly from git - no npm, no pypi, no fuss
git clone https://github.com/lirrensi/trashcone.git
# that's it. seriously.
```

One file. Zero config. Works offline. Your vectors are stored in a `.db` file you can backup, move, or delete like any other file.

---

## Installation

### JavaScript / TypeScript

```bash
# From git
npm install github:lirrensi/trashcone#master:js
# or with pnpm
pnpm add github:lirrensi/trashcone#master:js
```

### Python

```bash
# From git
pip install git+https://github.com/lirrensi/trashcone.git#subdirectory=py
# With built-in embedder support:
pip install "git+https://github.com/lirrensi/trashcone.git#subdirectory=py&egg=trashcone-db[embedder]"
```

> **Note:** The optional embedder dependencies are a bit heavy (ML things, you know), but they Just Work™. If you bring your own embeddings, the core package is lightweight.

---

## Quick Start

### JavaScript

```javascript
import { TrashCone } from "trashcone";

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

---

## Features

- **🗂️ Namespace-based isolation** - Multiple logical collections in one DB file
- **🎯 Metadata filtering** - Filter search results by arbitrary JSON fields
- **🔌 Bring your own embedder** - Use the built-in one, or inject your own embedding function
- **📦 Single file storage** - One `.db` file, easy to backup, move, delete
- **🔄 Identical API** - Same interface in JavaScript and Python
- **⚡ Zero config** - No setup, no services, no Docker, no headaches

---

## Embedders: Your Choice

TrashCone doesn't force anything on you:

**Option 1: Bring Your Own Embeddings**  
Already have vectors? Just pass them in. No extra dependencies.

**Option 2: Use the Built-in Embedder**  
Install with `[embedder]` and get sentence-transformers out of the box. Yes, it's a bit heavy (~500MB first time), but then you never think about it again.

```python
# Python - using built-in embedder
from trashcone import TrashCone, TrashConeConfig

config = TrashConeConfig(dimensions=384, embedder="default")
db = TrashCone(config)

# Now you can store text directly - it embeds automatically!
db.store("docs", {"title": "Hello"}, "This is some text to embed")
```

```javascript
// JavaScript - bring your own embedder function
import { TrashCone } from "trashcone";

const db = new TrashCone({ 
  dimensions: 384,
  embedder: async (text) => {
    // Your embedding logic here
    return [0.1, 0.2, ...]; // vector
  }
});
```

---

## Documentation

See [docs/](docs/) for full documentation:
- [product.md](docs/product.md) - What is TrashCone
- [arch_index.md](docs/arch_index.md) - Architecture overview

---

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

### Both

```bash
make test    # Run all tests
make build   # Build both packages
make clean   # Clean build artifacts
```

---

## When to Use TrashCone

✅ **Perfect for:**
- Prototyping vector search features
- Local development & testing
- Small to medium datasets (thousands to low millions of vectors)
- Offline-first applications
- "I just need it to work" scenarios

❌ **Look elsewhere if:**
- You need billion-scale vector search
- You require distributed clustering
- You want managed cloud infrastructure
- You enjoy configuring Kubernetes

---

## License

MIT — do whatever you want, just don't blame us if it's too simple 😉
