# TrashCone Python

Zero-config embedded vector database for Python.

## Installation

```bash
pip install trashcone-db
```

## Usage

```python
from trashcone import TrashCone, TrashConeConfig

config = TrashConeConfig(dimensions=384)
db = TrashCone(config)

# Store vectors
db.store("docs", {"title": "Hello"}, vector)

# Search
results = db.search("docs", {}, query_vector, top_k=5)

# Cleanup
db.close()
```
