/**
 * TrashCone E2E Tests - Real Embeddings & Semantic Search
 * 
 * These tests use the ACTUAL Embedder with transformers.js.
 * Model will be downloaded on first run (~25MB for MiniLM-L6-v2).
 * 
 * Run with: pnpm test:e2e
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { TrashCone, Embedder } from "../dist/index.js";
import fs from "fs";
import path from "path";

// ============================================================================
// TEST UTILITIES
// ============================================================================

const E2E_BASE_PATH = "./test-trashcone-e2e";
const DEFAULT_MODEL = "Xenova/all-MiniLM-L6-v2";
const DEFAULT_DIMENSIONS = 384;

// Longer timeout for model loading and inference
const E2E_TIMEOUT = 120000; // 2 minutes

function cleanupE2EDir(): void {
    if (fs.existsSync(E2E_BASE_PATH)) {
        fs.rmSync(E2E_BASE_PATH, { recursive: true, force: true });
    }
}

// Cosine similarity for verification
function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) throw new Error("Vectors must have same length");
    
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    
    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ============================================================================
// REAL EMBEDDER TESTS
// ============================================================================

describe("Real Embedder", () => {
    let embedder: Embedder;

    beforeEach(() => {
        // Suppress console logs during model loading
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(async () => {
        if (embedder) await embedder.close();
        vi.restoreAllMocks();
    });

    it("should load model and produce embeddings", async () => {
        embedder = new Embedder();
        
        const embedding = await embedder.embed("Hello, world!");
        
        expect(Array.isArray(embedding)).toBe(true);
        expect(embedding.length).toBe(DEFAULT_DIMENSIONS);
        expect(embedding.every(v => typeof v === "number")).toBe(true);
    }, E2E_TIMEOUT);

    it("should return correct dimensions via getDimensions()", () => {
        embedder = new Embedder();
        expect(embedder.getDimensions()).toBe(DEFAULT_DIMENSIONS);
    });

    it("should produce different embeddings for different texts", async () => {
        embedder = new Embedder();
        
        const emb1 = await embedder.embed("The cat sat on the mat");
        const emb2 = await embedder.embed("Quantum entanglement defies classical physics");
        
        const similarity = cosineSimilarity(emb1, emb2);
        
        // Very different topics should have relatively low similarity (< 0.7)
        // Note: All embeddings from same model share some baseline similarity
        expect(similarity).toBeLessThan(0.7);
    }, E2E_TIMEOUT);

    it("should produce similar embeddings for semantically similar texts", async () => {
        embedder = new Embedder();
        
        const emb1 = await embedder.embed("The cat sat on the mat");
        const emb2 = await embedder.embed("A feline rested on the rug");
        
        const similarity = cosineSimilarity(emb1, emb2);
        
        // Semantically similar texts should have high similarity (> 0.6)
        expect(similarity).toBeGreaterThan(0.6);
    }, E2E_TIMEOUT);

    it("should handle empty string", async () => {
        embedder = new Embedder();
        
        const embedding = await embedder.embed("");
        
        expect(embedding.length).toBe(DEFAULT_DIMENSIONS);
        // Empty string produces a valid embedding (all zeros or near-zeros typically)
    }, E2E_TIMEOUT);

    it("should handle very long text", async () => {
        embedder = new Embedder();
        
        const longText = "This is a sentence. ".repeat(500);
        const embedding = await embedder.embed(longText);
        
        expect(embedding.length).toBe(DEFAULT_DIMENSIONS);
    }, E2E_TIMEOUT);

    it("should handle unicode and emoji", async () => {
        embedder = new Embedder();
        
        const unicodeText = "Hello 你好 مرحبا Привет 🐱🎉🔥";
        const embedding = await embedder.embed(unicodeText);
        
        expect(embedding.length).toBe(DEFAULT_DIMENSIONS);
    }, E2E_TIMEOUT);

    it("should handle code snippets", async () => {
        embedder = new Embedder();
        
        const code = `
            function fibonacci(n: number): number {
                if (n <= 1) return n;
                return fibonacci(n - 1) + fibonacci(n - 2);
            }
        `;
        const embedding = await embedder.embed(code);
        
        expect(embedding.length).toBe(DEFAULT_DIMENSIONS);
    }, E2E_TIMEOUT);
});

// ============================================================================
// SEMANTIC SEARCH TESTS
// ============================================================================

describe("Semantic Search", () => {
    let db: TrashCone;
    let embedder: Embedder;

    beforeEach(async () => {
        cleanupE2EDir();
        vi.spyOn(console, "log").mockImplementation(() => {});
        
        embedder = new Embedder();
        db = new TrashCone({
            dimensions: DEFAULT_DIMENSIONS,
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        // Wait for worker initialization
        await new Promise(resolve => setTimeout(resolve, 100));
    });

    afterEach(async () => {
        await db.close();
        await embedder.close();
        cleanupE2EDir();
        vi.restoreAllMocks();
    });

    it("should store text and make it searchable", async () => {
        const stored = await db.storeText("test", { id: "doc-1" }, "Hello, world!");
        expect(stored).toBe(true);
        
        const results = await db.storeText("test", { id: "doc-2" }, "Goodbye, world!")
            .then(() => embedder.embed("Hello, world!"))
            .then(queryVec => db.search("test", {}, queryVec));
        
        expect(results.length).toBeGreaterThan(0);
    }, E2E_TIMEOUT);

    it("should rank semantically similar documents higher", async () => {
        // Store documents about different topics
        await db.storeText("semantic", { id: "cat-1", topic: "cats" }, 
            "A cat is a small domesticated feline mammal");
        await db.storeText("semantic", { id: "cat-2", topic: "cats" }, 
            "Cats are popular pets known for their independence");
        await db.storeText("semantic", { id: "dog-1", topic: "dogs" }, 
            "Dogs are loyal companions and great family pets");
        await db.storeText("semantic", { id: "car-1", topic: "cars" }, 
            "Electric cars are becoming increasingly popular");
        await db.storeText("semantic", { id: "code-1", topic: "programming" }, 
            "TypeScript adds static typing to JavaScript");
        
        // Query about cats
        const queryVec = await embedder.embed("feline pets that purr");
        const results = await db.search("semantic", {}, queryVec, { topK: 5 });
        
        // Cat documents should rank higher
        expect(results.length).toBe(5);
        const topResults = results.slice(0, 2);
        const catResults = topResults.filter(r => r.topic === "cats");
        
        // At least one of the top 2 should be about cats
        expect(catResults.length).toBeGreaterThanOrEqual(1);
    }, E2E_TIMEOUT);

    it("should differentiate between unrelated topics", async () => {
        await db.storeText("topics", { id: "programming" }, 
            "JavaScript is a programming language for web development");
        await db.storeText("topics", { id: "cooking" }, 
            "Baking bread requires flour, water, and yeast");
        await db.storeText("topics", { id: "astronomy" }, 
            "Black holes are regions of spacetime with extreme gravity");
        
        // Query about programming
        const programmingQuery = await embedder.embed("software development and coding");
        const results = await db.search("topics", {}, programmingQuery, { topK: 3 });
        
        // Programming document should rank first
        expect(results[0].id).toBe("programming");
    }, E2E_TIMEOUT);

    it("should handle semantic search with metadata filtering", async () => {
        await db.storeText("filtered", { id: "cat-doc", category: "animal", type: "pet" }, 
            "Cats are independent pets");
        await db.storeText("filtered", { id: "dog-doc", category: "animal", type: "pet" }, 
            "Dogs are loyal pets");
        await db.storeText("filtered", { id: "car-doc", category: "vehicle", type: "transport" }, 
            "Cars are common vehicles");
        
        // Query about pets, filter by category
        const queryVec = await embedder.embed("domestic animals kept for companionship");
        const results = await db.search("filtered", { category: "animal" }, queryVec, { topK: 10 });
        
        expect(results.length).toBe(2);
        results.forEach(r => {
            expect(r.category).toBe("animal");
        });
    }, E2E_TIMEOUT);
});

// ============================================================================
// FULL LIFECYCLE TESTS
// ============================================================================

describe("Full Lifecycle", () => {
    let embedder: Embedder;

    beforeEach(() => {
        cleanupE2EDir();
        vi.spyOn(console, "log").mockImplementation(() => {});
        embedder = new Embedder();
    });

    afterEach(async () => {
        await embedder.close();
        cleanupE2EDir();
        vi.restoreAllMocks();
    });

    it("should complete full CRUD cycle with real embeddings", async () => {
        // Create
        const db = new TrashCone({
            dimensions: DEFAULT_DIMENSIONS,
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        // Store
        const stored = await db.storeText("lifecycle", 
            { id: "doc-1", content: "test document" }, 
            "This is a test document about machine learning"
        );
        expect(stored).toBe(true);
        
        // Read (search)
        const queryVec = await embedder.embed("machine learning and AI");
        const found = await db.search("lifecycle", { id: "doc-1" }, queryVec);
        expect(found.length).toBe(1);
        expect(found[0].content).toBe("test document");
        
        // Delete
        const deleted = await db.delete("lifecycle", { id: "doc-1" });
        expect(deleted).toBe(true);
        
        // Verify deletion
        const afterDelete = await db.search("lifecycle", {}, queryVec);
        expect(afterDelete.length).toBe(0);
        
        await db.close();
    }, E2E_TIMEOUT);

    it("should persist data across sessions", async () => {
        // Session 1: Create and store
        const db1 = new TrashCone({
            dimensions: DEFAULT_DIMENSIONS,
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        await db1.storeText("persist", 
            { id: "persistent", value: 42 }, 
            "Persistent data storage test"
        );
        await db1.close();
        
        // Session 2: Reopen and verify
        const db2 = new TrashCone({
            dimensions: DEFAULT_DIMENSIONS,
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        const queryVec = await embedder.embed("data storage persistence");
        const results = await db2.search("persist", {}, queryVec);
        
        expect(results.length).toBe(1);
        expect(results[0].value).toBe(42);
        
        await db2.close();
    }, E2E_TIMEOUT);

    it("should handle bulk text insertion", async () => {
        const db = new TrashCone({
            dimensions: DEFAULT_DIMENSIONS,
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        const documents = [
            "The quick brown fox jumps over the lazy dog",
            "Machine learning is transforming technology",
            "Climate change affects global weather patterns",
            "Music brings people together across cultures",
            "Space exploration advances human knowledge"
        ];
        
        for (let i = 0; i < documents.length; i++) {
            const result = await db.storeText("bulk", 
                { id: `doc-${i}`, index: i }, 
                documents[i]
            );
            expect(result).toBe(true);
        }
        
        // Verify all stored
        const queryVec = await embedder.embed("technology and artificial intelligence");
        const results = await db.search("bulk", {}, queryVec, { topK: 10 });
        expect(results.length).toBe(5);
        
        await db.close();
    }, E2E_TIMEOUT);

    it("should maintain namespace isolation with real embeddings", async () => {
        const db = new TrashCone({
            dimensions: DEFAULT_DIMENSIONS,
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        // Store in different namespaces
        await db.storeText("ns-alpha", { id: "shared", source: "alpha" }, 
            "Content from alpha namespace");
        await db.storeText("ns-beta", { id: "shared", source: "beta" }, 
            "Content from beta namespace");
        
        // Search each namespace
        const queryVec = await embedder.embed("namespace content");
        
        const alphaResults = await db.search("ns-alpha", {}, queryVec);
        const betaResults = await db.search("ns-beta", {}, queryVec);
        
        expect(alphaResults.length).toBe(1);
        expect(alphaResults[0].source).toBe("alpha");
        
        expect(betaResults.length).toBe(1);
        expect(betaResults[0].source).toBe("beta");
        
        await db.close();
    }, E2E_TIMEOUT);
});

// ============================================================================
// EDGE CASES WITH REAL EMBEDDINGS
// ============================================================================

describe("Edge Cases with Real Embeddings", () => {
    let db: TrashCone;
    let embedder: Embedder;

    beforeEach(async () => {
        cleanupE2EDir();
        vi.spyOn(console, "log").mockImplementation(() => {});
        
        embedder = new Embedder();
        db = new TrashCone({
            dimensions: DEFAULT_DIMENSIONS,
            basePath: E2E_BASE_PATH,
            embedder
        });
    });

    afterEach(async () => {
        await db.close();
        await embedder.close();
        cleanupE2EDir();
        vi.restoreAllMocks();
    });

    it("should handle very similar texts", async () => {
        await db.storeText("similar", { id: "original" }, 
            "The cat sat on the mat");
        await db.storeText("similar", { id: "similar-1" }, 
            "A cat sat on a mat");
        await db.storeText("similar", { id: "different" }, 
            "Quantum mechanics explains subatomic particles");
        
        const queryVec = await embedder.embed("feline on a rug");
        const results = await db.search("similar", {}, queryVec, { topK: 3 });
        
        // The two cat-related docs should rank above the quantum one
        const catDocs = results.filter(r => r.id === "original" || r.id === "similar-1");
        const quantumDoc = results.find(r => r.id === "different");
        
        // Cat docs should have better (lower) scores than quantum
        if (catDocs.length > 0 && quantumDoc) {
            const catScores = catDocs.map(d => d.score);
            const maxCatScore = Math.max(...catScores);
            expect(maxCatScore).toBeLessThan(quantumDoc.score);
        }
    }, E2E_TIMEOUT);

    it("should handle multilingual content", async () => {
        await db.storeText("multilingual", { id: "english" }, 
            "Hello, how are you?");
        await db.storeText("multilingual", { id: "spanish" }, 
            "Hola, como estas?");
        await db.storeText("multilingual", { id: "french" }, 
            "Bonjour, comment allez-vous?");
        await db.storeText("multilingual", { id: "chinese" }, 
            "你好，你好吗？");
        await db.storeText("multilingual", { id: "unrelated" }, 
            "The stock market fluctuates daily");
        
        // Query in English - should find greetings
        const queryVec = await embedder.embed("greeting and asking about wellbeing");
        const results = await db.search("multilingual", {}, queryVec, { topK: 5 });
        
        expect(results.length).toBe(5);
        // Unrelated doc should rank last (highest distance)
        const unrelatedIdx = results.findIndex(r => r.id === "unrelated");
        expect(unrelatedIdx).toBeGreaterThanOrEqual(3);
    }, E2E_TIMEOUT);

    it("should handle technical documentation", async () => {
        await db.storeText("techdocs", { id: "api" }, 
            "The REST API endpoint accepts JSON payloads and returns HTTP status codes");
        await db.storeText("techdocs", { id: "database" }, 
            "SQLite is a lightweight embedded database that stores data in a single file");
        await db.storeText("techdocs", { id: "frontend" }, 
            "React components manage state and render UI elements based on props");
        
        const queryVec = await embedder.embed("web service interface data exchange");
        const results = await db.search("techdocs", {}, queryVec, { topK: 3 });
        
        // API doc should rank highest for this query
        expect(results[0].id).toBe("api");
    }, E2E_TIMEOUT);

    it("should handle special characters in text", async () => {
        const specialTexts = [
            { id: "quotes", text: "He said \"Hello\" and she replied 'Hi there'" },
            { id: "newlines", text: "Line one\nLine two\r\nLine three" },
            { id: "tabs", text: "Column1\tColumn2\tColumn3" },
            { id: "backslash", text: "Path: C:\\Users\\Documents\\file.txt" },
        ];
        
        for (const item of specialTexts) {
            const result = await db.storeText("special", { id: item.id }, item.text);
            expect(result).toBe(true);
        }
        
        // Search and verify all are stored
        const queryVec = await embedder.embed("text with special formatting");
        const results = await db.search("special", {}, queryVec, { topK: 10 });
        expect(results.length).toBe(4);
    }, E2E_TIMEOUT);

    it("should handle repeated text storage (upsert scenario)", async () => {
        // Store same id multiple times (simulating update)
        await db.storeText("upsert", { id: "doc-1", version: 1 }, "Original content");
        await db.storeText("upsert", { id: "doc-1", version: 2 }, "Updated content");
        await db.storeText("upsert", { id: "doc-1", version: 3 }, "Final content");
        
        const queryVec = await embedder.embed("Final updated document");
        const results = await db.search("upsert", {}, queryVec, { topK: 10 });
        
        // Should have 3 entries (SQLite doesn't auto-update on same metadata)
        expect(results.length).toBe(3);
    }, E2E_TIMEOUT);

    it("should handle empty search results gracefully", async () => {
        await db.storeText("empty-test", { id: "doc-1" }, "Some content here");
        
        const queryVec = await embedder.embed("completely unrelated topic about quantum physics");
        const results = await db.search("nonexistent-namespace", {}, queryVec);
        
        expect(results).toEqual([]);
    }, E2E_TIMEOUT);

    it("should handle delete after search", async () => {
        await db.storeText("delete-after", { id: "keep" }, "Document to keep");
        await db.storeText("delete-after", { id: "remove" }, "Document to remove");
        
        // Verify both exist
        const queryVec = await embedder.embed("document");
        let results = await db.search("delete-after", {}, queryVec);
        expect(results.length).toBe(2);
        
        // Delete one
        await db.delete("delete-after", { id: "remove" });
        
        // Verify only one remains
        results = await db.search("delete-after", {}, queryVec);
        expect(results.length).toBe(1);
        expect(results[0].id).toBe("keep");
    }, E2E_TIMEOUT);
});

// ============================================================================
// PERFORMANCE TESTS
// ============================================================================

describe("Performance Benchmarks", () => {
    let db: TrashCone;
    let embedder: Embedder;

    beforeEach(async () => {
        cleanupE2EDir();
        vi.spyOn(console, "log").mockImplementation(() => {});
        
        embedder = new Embedder();
        db = new TrashCone({
            dimensions: DEFAULT_DIMENSIONS,
            basePath: E2E_BASE_PATH,
            embedder
        });
    });

    afterEach(async () => {
        await db.close();
        await embedder.close();
        cleanupE2EDir();
        vi.restoreAllMocks();
    });

    it("should embed and store in reasonable time", async () => {
        const start = Date.now();
        
        await db.storeText("perf", { id: "perf-1" }, 
            "This is a performance test document with some meaningful content");
        
        const elapsed = Date.now() - start;
        
        // Should complete within 10 seconds (generous for model loading)
        expect(elapsed).toBeLessThan(10000);
    }, E2E_TIMEOUT);

    it("should search in reasonable time after bulk insert", async () => {
        // Insert 20 documents
        for (let i = 0; i < 20; i++) {
            await db.storeText("bulk-perf", { id: `doc-${i}`, index: i }, 
                `Document number ${i} with some unique content about topic ${i % 5}`);
        }
        
        // Time the search
        const start = Date.now();
        const queryVec = await embedder.embed("topic and content");
        const results = await db.search("bulk-perf", {}, queryVec, { topK: 10 });
        const elapsed = Date.now() - start;
        
        expect(results.length).toBe(10);
        // Search should be fast (< 5 seconds including embedding)
        expect(elapsed).toBeLessThan(5000);
    }, E2E_TIMEOUT * 2);
});

// ============================================================================
// INTEGRATION: TRASHCONE + EMBEDDER AS COMPLETE SYSTEM
// ============================================================================

describe("Complete System Integration", () => {
    let db: TrashCone;
    let embedder: Embedder;

    beforeEach(async () => {
        cleanupE2EDir();
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(async () => {
        if (db) await db.close();
        if (embedder) await embedder.close();
        cleanupE2EDir();
        vi.restoreAllMocks();
    });

    it("should work as documented in README example", async () => {
        // Create embedder
        embedder = new Embedder();
        
        // Create database with embedder
        db = new TrashCone({
            dimensions: embedder.getDimensions(),
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        // Store documents
        await db.storeText("knowledge", { id: "doc-1", source: "wiki" }, 
            "Paris is the capital city of France, known for the Eiffel Tower");
        await db.storeText("knowledge", { id: "doc-2", source: "wiki" }, 
            "Tokyo is the capital of Japan, famous for its technology and cuisine");
        await db.storeText("knowledge", { id: "doc-3", source: "wiki" }, 
            "Python is a popular programming language for machine learning");
        
        // Search
        const queryVec = await embedder.embed("European capital city");
        const results = await db.search("knowledge", {}, queryVec, { topK: 3 });
        
        // Paris document should rank highest
        expect(results.length).toBe(3);
        expect(results[0].id).toBe("doc-1"); // Paris
        
        // Close
        await db.close();
        await embedder.close();
        
        // Reopen and verify persistence
        embedder = new Embedder();
        db = new TrashCone({
            dimensions: embedder.getDimensions(),
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        const queryVec2 = await embedder.embed("programming languages");
        const results2 = await db.search("knowledge", {}, queryVec2, { topK: 1 });
        expect(results2[0].id).toBe("doc-3"); // Python
    }, E2E_TIMEOUT);

    it("should support multiple embedder instances", async () => {
        embedder = new Embedder();
        db = new TrashCone({
            dimensions: embedder.getDimensions(),
            basePath: E2E_BASE_PATH,
            embedder
        });
        
        // Store using storeText
        await db.storeText("multi", { id: "text-1" }, "Text stored via storeText");
        
        // Store using raw vector from embedder
        const vec = await embedder.embed("Text stored via store");
        await db.store("multi", { id: "text-2" }, vec);
        
        const queryVec = await embedder.embed("stored text");
        const results = await db.search("multi", {}, queryVec);
        
        expect(results.length).toBe(2);
    }, E2E_TIMEOUT);
});
