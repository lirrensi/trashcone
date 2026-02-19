# TrashCone

A zero-config embedded vector database for JavaScript. Import it, point it at a directory, start storing vectors.

## What It Is

TrashCone is a thin wrapper around SQLite + sqlite-vec that gives you vector similarity search without running a separate database server. Everything lives in a single file on disk. No Docker, no external services, no setup.

## Core Use Case

You're building something that needs vector search (semantic search, RAG, recommendations, clustering) but you don't want the operational overhead of Pinecone, Milvus, or Qdrant. You just want to `npm install` and go.

## Features

- **Namespace-based isolation** - Multiple logical collections in one DB
- **Metadata filtering** - Filter search results by arbitrary JSON fields
- **Optional embedder injection** - Bring your own embedding model, or just pass raw vectors
- **Worker threads** - SQLite is synchronous, but TrashCone runs it in a worker pool so your main thread stays async
- **Single file storage** - One `.db` file, easy to backup, move, delete

## How It Works

1. You create a TrashCone instance with a path and vector dimensions
2. You store documents with metadata + vectors (or text if you injected an embedder)
3. You search with a query vector + optional metadata filters
4. Results come back sorted by similarity (cosine distance)

## Philosophy

- Minimal API surface
- No runtime dependencies you don't need (embedder is optional)
- Portable - the database is just a file
- Good enough for prototypes, small apps, local tools
