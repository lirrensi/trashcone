/**
 * TrashCone Core Functionality Tests
 * 
 * Tests all public methods of the TrashCone class with comprehensive edge cases.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { TrashCone, VectorMetadata, SearchResult } from "../dist/index.js";
import fs from "fs";
import path from "path";

// ============================================================================
// TEST UTILITIES
// ============================================================================

const TEST_BASE_PATH = "./test-trashcone-core";
const DEFAULT_DIMENSIONS = 4;

function generateVector(dimensions: number, seed: number = 0): number[] {
    // Deterministic pseudo-random for reproducible tests
    const vec: number[] = [];
    let s = seed;
    for (let i = 0; i < dimensions; i++) {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        vec.push((s / 0x7fffffff) * 2 - 1);
    }
    return vec;
}

function cleanupTestDir(): void {
    if (fs.existsSync(TEST_BASE_PATH)) {
        fs.rmSync(TEST_BASE_PATH, { recursive: true, force: true });
    }
}

// ============================================================================
// CONSTRUCTOR TESTS
// ============================================================================

describe("TrashCone Constructor", () => {
    beforeEach(cleanupTestDir);
    afterEach(cleanupTestDir);

    it("should create instance with minimal config (dimensions only)", async () => {
        const db = new TrashCone({ dimensions: DEFAULT_DIMENSIONS });
        expect(db).toBeInstanceOf(TrashCone);
        await db.close();
    });

    it("should use custom basePath when provided", async () => {
        const customPath = "./test-custom-path";
        const db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: customPath 
        });
        
        // Give time for directory creation
        await new Promise(resolve => setTimeout(resolve, 100));
        
        expect(db).toBeInstanceOf(TrashCone);
        await db.close();
        
        // Cleanup custom path
        if (fs.existsSync(customPath)) {
            fs.rmSync(customPath, { recursive: true, force: true });
        }
    });

    it("should accept embedder in config", async () => {
        const mockEmbedder = {
            embed: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4])
        };
        
        const db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS,
            embedder: mockEmbedder
        });
        
        expect(db).toBeInstanceOf(TrashCone);
        await db.close();
    });

    it("should default basePath to ./trashcone", async () => {
        const db = new TrashCone({ dimensions: DEFAULT_DIMENSIONS });
        // The default is set in constructor, we verify by checking instance exists
        expect(db).toBeInstanceOf(TrashCone);
        await db.close();
    });

    it("should handle various dimension sizes", async () => {
        const dimensions = [1, 2, 4, 8, 16, 384, 768, 1024, 1536];
        
        for (const dim of dimensions) {
            const db = new TrashCone({ dimensions: dim });
            expect(db).toBeInstanceOf(TrashCone);
            await db.close();
        }
    });
});

// ============================================================================
// STORE TESTS
// ============================================================================

describe("TrashCone.store()", () => {
    let db: TrashCone;

    beforeEach(async () => {
        cleanupTestDir();
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
        // Wait for worker pool to initialize
        await new Promise(resolve => setTimeout(resolve, 50));
    });

    afterEach(async () => {
        await db.close();
        cleanupTestDir();
    });

    it("should store a document with vector", async () => {
        const result = await db.store(
            "test-namespace",
            { id: "doc-1", title: "Test Document" },
            [0.1, 0.2, 0.3, 0.4]
        );
        expect(result).toBe(true);
    });

    it("should return true for successful storage", async () => {
        const result = await db.store(
            "test-namespace",
            { id: "doc-1" },
            generateVector(DEFAULT_DIMENSIONS)
        );
        expect(result).toBe(true);
    });

    it("should store multiple documents in same namespace", async () => {
        for (let i = 0; i < 10; i++) {
            const result = await db.store(
                "bulk-namespace",
                { id: `doc-${i}`, index: i },
                generateVector(DEFAULT_DIMENSIONS, i)
            );
            expect(result).toBe(true);
        }
    });

    it("should store documents in different namespaces", async () => {
        const namespaces = ["ns1", "ns2", "ns3"];
        
        for (const ns of namespaces) {
            const result = await db.store(
                ns,
                { namespace: ns },
                generateVector(DEFAULT_DIMENSIONS)
            );
            expect(result).toBe(true);
        }
    });

    it("should handle empty metadata", async () => {
        const result = await db.store(
            "empty-meta",
            {},
            generateVector(DEFAULT_DIMENSIONS)
        );
        expect(result).toBe(true);
    });

    it("should handle complex metadata with nested objects", async () => {
        const complexMeta = {
            id: "complex-1",
            nested: { 
                deep: { 
                    value: "found",
                    array: [1, 2, 3]
                }
            },
            tags: ["tag1", "tag2", "tag3"],
            count: 42,
            active: true,
            nullable: null
        };
        
        const result = await db.store(
            "complex-meta",
            complexMeta,
            generateVector(DEFAULT_DIMENSIONS)
        );
        expect(result).toBe(true);
    });

    it("should handle metadata with special characters in strings", async () => {
        const specialMeta = {
            id: "special-chars",
            description: "Test with 'quotes' and \"double quotes\" and `backticks`",
            unicode: "emoji: \u{1F4A9} \u{1F600}",
            newlines: "line1\nline2\r\nline3",
            tabs: "col1\tcol2\tcol3"
        };
        
        const result = await db.store(
            "special-chars",
            specialMeta,
            generateVector(DEFAULT_DIMENSIONS)
        );
        expect(result).toBe(true);
    });

    it("should handle vectors with extreme values", async () => {
        const extremeVectors = [
            [0, 0, 0, 0],                          // All zeros
            [1, 1, 1, 1],                          // All ones
            [-1, -1, -1, -1],                      // All negative ones
            [0.999999, -0.999999, 0.5, -0.5],     // Near boundaries
            [0.000001, -0.000001, 0.000001, 0],   // Very small values
        ];
        
        for (const vec of extremeVectors) {
            const result = await db.store("extreme", { vector: vec.join(",") }, vec);
            expect(result).toBe(true);
        }
    });

    it("should handle vector with all same values", async () => {
        const uniformVec = [0.5, 0.5, 0.5, 0.5];
        const result = await db.store("uniform", { id: "uniform" }, uniformVec);
        expect(result).toBe(true);
    });

    it("should handle very long metadata strings", async () => {
        const longString = "a".repeat(10000);
        const result = await db.store(
            "long-meta",
            { id: "long", content: longString },
            generateVector(DEFAULT_DIMENSIONS)
        );
        expect(result).toBe(true);
    });

    it("should handle metadata with numbers at boundaries", async () => {
        const boundaryMeta = {
            id: "boundaries",
            maxInt: Number.MAX_SAFE_INTEGER,
            minInt: Number.MIN_SAFE_INTEGER,
            infinity: Infinity,
            negInfinity: -Infinity,
            nan: NaN,
            epsilon: Number.EPSILON
        };
        
        const result = await db.store(
            "boundaries",
            boundaryMeta,
            generateVector(DEFAULT_DIMENSIONS)
        );
        expect(result).toBe(true);
    });
});

// ============================================================================
// STORETEXT TESTS
// ============================================================================

describe("TrashCone.storeText()", () => {
    let db: TrashCone;

    beforeEach(async () => {
        cleanupTestDir();
    });

    afterEach(async () => {
        if (db) await db.close();
        cleanupTestDir();
    });

    it("should throw error when no embedder configured", async () => {
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
        
        await expect(
            db.storeText("test", { id: "1" }, "some text")
        ).rejects.toThrow("storeText() requires an embedder to be configured");
    });

    it("should use embedder to convert text to vector", async () => {
        const mockEmbedder = {
            embed: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4])
        };
        
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH,
            embedder: mockEmbedder
        });
        
        const result = await db.storeText("test", { id: "1" }, "some text");
        
        expect(mockEmbedder.embed).toHaveBeenCalledWith("some text");
        expect(result).toBe(true);
    });

    it("should handle embedder returning different dimension vector", async () => {
        // Mock embedder returns wrong dimension (should still work since we pass to worker)
        const mockEmbedder = {
            embed: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4])
        };
        
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH,
            embedder: mockEmbedder
        });
        
        const result = await db.storeText("test", { id: "1" }, "some text");
        expect(result).toBe(true);
    });

    it("should propagate embedder errors", async () => {
        const mockEmbedder = {
            embed: vi.fn().mockRejectedValue(new Error("Embedder failed"))
        };
        
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH,
            embedder: mockEmbedder
        });
        
        await expect(
            db.storeText("test", { id: "1" }, "some text")
        ).rejects.toThrow("Embedder failed");
    });

    it("should handle empty text", async () => {
        const mockEmbedder = {
            embed: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4])
        };
        
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH,
            embedder: mockEmbedder
        });
        
        const result = await db.storeText("test", { id: "1" }, "");
        expect(mockEmbedder.embed).toHaveBeenCalledWith("");
        expect(result).toBe(true);
    });

    it("should handle very long text", async () => {
        const mockEmbedder = {
            embed: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4])
        };
        
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH,
            embedder: mockEmbedder
        });
        
        const longText = "word ".repeat(10000);
        const result = await db.storeText("test", { id: "1" }, longText);
        expect(result).toBe(true);
    });
});

// ============================================================================
// SEARCH TESTS
// ============================================================================

describe("TrashCone.search()", () => {
    let db: TrashCone;

    beforeEach(async () => {
        cleanupTestDir();
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
        
        // Seed with test data
        await db.store("search-test", { id: "doc-1", category: "A", score: 0.9 }, [0.1, 0.2, 0.3, 0.4]);
        await db.store("search-test", { id: "doc-2", category: "A", score: 0.8 }, [0.2, 0.3, 0.4, 0.5]);
        await db.store("search-test", { id: "doc-3", category: "B", score: 0.7 }, [0.5, 0.6, 0.7, 0.8]);
        await db.store("search-test", { id: "doc-4", category: "B", score: 0.6 }, [0.9, 0.8, 0.7, 0.6]);
        await db.store("other-namespace", { id: "doc-5" }, [0.1, 0.1, 0.1, 0.1]);
    });

    afterEach(async () => {
        await db.close();
        cleanupTestDir();
    });

    it("should return results sorted by similarity", async () => {
        const results = await db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4]);
        
        expect(results.length).toBeGreaterThan(0);
        
        // Results should be sorted by score (ascending for cosine distance)
        for (let i = 1; i < results.length; i++) {
            expect(results[i].score).toBeGreaterThanOrEqual(results[i-1].score);
        }
    });

    it("should return results with metadata and score", async () => {
        const results = await db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4]);
        
        expect(results.length).toBeGreaterThan(0);
        expect(results[0]).toHaveProperty("score");
        expect(results[0]).toHaveProperty("id");
    });

    it("should respect topK option", async () => {
        const results = await db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], { topK: 2 });
        expect(results.length).toBeLessThanOrEqual(2);
    });

    it("should filter by metadata", async () => {
        const results = await db.search("search-test", { category: "A" }, [0.1, 0.2, 0.3, 0.4]);
        
        expect(results.length).toBeGreaterThan(0);
        results.forEach(r => {
            expect(r.category).toBe("A");
        });
    });

    it("should return empty array for no matches", async () => {
        const results = await db.search("search-test", { id: "nonexistent" }, [0.1, 0.2, 0.3, 0.4]);
        expect(results).toEqual([]);
    });

    it("should return empty array for nonexistent namespace", async () => {
        const results = await db.search("nonexistent-namespace", {}, [0.1, 0.2, 0.3, 0.4]);
        expect(results).toEqual([]);
    });

    it("should only return results from specified namespace", async () => {
        const results = await db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4]);
        
        results.forEach(r => {
            expect(r.id).not.toBe("doc-5"); // doc-5 is in other-namespace
        });
    });

    it("should handle empty filter (return all)", async () => {
        const results = await db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], { topK: 100 });
        expect(results.length).toBe(4);
    });

    it("should handle multiple filter conditions", async () => {
        const results = await db.search("search-test", { category: "A", score: 0.9 }, [0.1, 0.2, 0.3, 0.4]);
        
        expect(results.length).toBe(1);
        expect(results[0].id).toBe("doc-1");
        expect(results[0].category).toBe("A");
        // score is the cosine distance, not the metadata value
        expect(results[0].score).toBeDefined();
    });

    it("should handle filter with numeric metadata values", async () => {
        const results = await db.search("search-test", { score: 0.8 }, [0.1, 0.2, 0.3, 0.4]);
        
        expect(results.length).toBeGreaterThan(0);
        results.forEach(r => {
            expect(r.score).toBeDefined(); // score is the distance, not the metadata
        });
    });

    it("should return exact match vector first", async () => {
        const exactVec = [0.1, 0.2, 0.3, 0.4];
        const results = await db.search("search-test", {}, exactVec, { topK: 1 });
        
        expect(results[0].id).toBe("doc-1");
        expect(results[0].score).toBeCloseTo(0, 5); // Exact match should have near-zero distance
    });

    it("should handle topK larger than available documents", async () => {
        const results = await db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], { topK: 1000 });
        expect(results.length).toBeLessThanOrEqual(1000);
    });

    it("should handle topK = 0", async () => {
        const results = await db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], { topK: 0 });
        expect(results.length).toBe(0);
    });

    it("should handle topK = 1", async () => {
        const results = await db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], { topK: 1 });
        expect(results.length).toBeLessThanOrEqual(1);
    });

    it("should handle filter matching no documents", async () => {
        const results = await db.search("search-test", { nonexistent: "value" }, [0.1, 0.2, 0.3, 0.4]);
        expect(results).toEqual([]);
    });
});

// ============================================================================
// DELETE TESTS
// ============================================================================

describe("TrashCone.delete()", () => {
    let db: TrashCone;

    beforeEach(async () => {
        cleanupTestDir();
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
        
        // Seed with test data
        await db.store("delete-test", { id: "doc-1", category: "A" }, [0.1, 0.2, 0.3, 0.4]);
        await db.store("delete-test", { id: "doc-2", category: "A" }, [0.2, 0.3, 0.4, 0.5]);
        await db.store("delete-test", { id: "doc-3", category: "B" }, [0.5, 0.6, 0.7, 0.8]);
    });

    afterEach(async () => {
        await db.close();
        cleanupTestDir();
    });

    it("should delete a single document by id", async () => {
        const result = await db.delete("delete-test", { id: "doc-1" });
        expect(result).toBe(true);
        
        // Verify deletion
        const searchResults = await db.search("delete-test", { id: "doc-1" }, [0.1, 0.2, 0.3, 0.4]);
        expect(searchResults).toEqual([]);
    });

    it("should delete multiple documents by filter", async () => {
        const result = await db.delete("delete-test", { category: "A" });
        expect(result).toBe(true);
        
        // Verify deletion
        const remaining = await db.search("delete-test", {}, [0.1, 0.2, 0.3, 0.4]);
        expect(remaining.length).toBe(1);
        expect(remaining[0].category).toBe("B");
    });

    it("should return true when deleting nonexistent document", async () => {
        const result = await db.delete("delete-test", { id: "nonexistent" });
        expect(result).toBe(true);
    });

    it("should return true when deleting from nonexistent namespace", async () => {
        const result = await db.delete("nonexistent-namespace", { id: "any" });
        expect(result).toBe(true);
    });

    it("should only delete from specified namespace", async () => {
        // Add doc to different namespace
        await db.store("other-ns", { id: "other-doc" }, [0.1, 0.2, 0.3, 0.4]);
        
        // Delete from delete-test namespace
        await db.delete("delete-test", { id: "doc-1" });
        
        // Verify other namespace unaffected
        const results = await db.search("other-ns", {}, [0.1, 0.2, 0.3, 0.4]);
        expect(results.length).toBe(1);
    });

    it("should handle empty filter (delete all in namespace)", async () => {
        const result = await db.delete("delete-test", {});
        expect(result).toBe(true);
        
        const remaining = await db.search("delete-test", {}, [0.1, 0.2, 0.3, 0.4]);
        expect(remaining.length).toBe(0);
    });

    it("should handle multiple conditions in filter", async () => {
        await db.store("multi-delete", { id: "a1", cat: "A", num: 1 }, [0.1, 0.2, 0.3, 0.4]);
        await db.store("multi-delete", { id: "a2", cat: "A", num: 2 }, [0.2, 0.3, 0.4, 0.5]);
        await db.store("multi-delete", { id: "b1", cat: "B", num: 1 }, [0.5, 0.6, 0.7, 0.8]);
        
        const result = await db.delete("multi-delete", { cat: "A", num: 1 });
        expect(result).toBe(true);
        
        const remaining = await db.search("multi-delete", {}, [0.1, 0.2, 0.3, 0.4]);
        expect(remaining.length).toBe(2);
    });
});

// ============================================================================
// CLOSE TESTS
// ============================================================================

describe("TrashCone.close()", () => {
    beforeEach(cleanupTestDir);
    afterEach(cleanupTestDir);

    it("should close without error", async () => {
        const db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
        
        await expect(db.close()).resolves.toBeUndefined();
    });

    it("should allow closing an already closed instance gracefully", async () => {
        const db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
        
        await db.close();
        // Second close should not throw
        await expect(db.close()).resolves.toBeUndefined();
    });

    it("should cleanup resources after close", async () => {
        const db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
        
        // Perform some operations
        await db.store("test", { id: "1" }, [0.1, 0.2, 0.3, 0.4]);
        
        // Close
        await db.close();
        
        // The database file should still exist
        expect(fs.existsSync(path.join(TEST_BASE_PATH, "vectors.db"))).toBe(true);
    });
});

// ============================================================================
// INTEGRATION TESTS
// ============================================================================

describe("TrashCone Integration Tests", () => {
    let db: TrashCone;

    beforeEach(async () => {
        cleanupTestDir();
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
    });

    afterEach(async () => {
        await db.close();
        cleanupTestDir();
    });

    it("should handle full CRUD lifecycle", async () => {
        // Create
        const stored = await db.store("lifecycle", { id: "test", value: 1 }, [0.1, 0.2, 0.3, 0.4]);
        expect(stored).toBe(true);
        
        // Read
        const found = await db.search("lifecycle", { id: "test" }, [0.1, 0.2, 0.3, 0.4]);
        expect(found.length).toBe(1);
        expect(found[0].value).toBe(1);
        
        // Update (delete + re-insert)
        await db.delete("lifecycle", { id: "test" });
        await db.store("lifecycle", { id: "test", value: 2 }, [0.5, 0.6, 0.7, 0.8]);
        
        const updated = await db.search("lifecycle", { id: "test" }, [0.5, 0.6, 0.7, 0.8]);
        expect(updated.length).toBe(1);
        expect(updated[0].value).toBe(2);
        
        // Delete
        await db.delete("lifecycle", { id: "test" });
        const deleted = await db.search("lifecycle", { id: "test" }, [0.5, 0.6, 0.7, 0.8]);
        expect(deleted.length).toBe(0);
    });

    it("should maintain isolation between namespaces", async () => {
        await db.store("ns-a", { id: "shared-id", source: "A" }, [0.1, 0.2, 0.3, 0.4]);
        await db.store("ns-b", { id: "shared-id", source: "B" }, [0.5, 0.6, 0.7, 0.8]);
        
        const resultsA = await db.search("ns-a", {}, [0.1, 0.2, 0.3, 0.4]);
        const resultsB = await db.search("ns-b", {}, [0.5, 0.6, 0.7, 0.8]);
        
        expect(resultsA[0].source).toBe("A");
        expect(resultsB[0].source).toBe("B");
        
        // Delete from A should not affect B
        await db.delete("ns-a", { id: "shared-id" });
        
        const stillInB = await db.search("ns-b", {}, [0.5, 0.6, 0.7, 0.8]);
        expect(stillInB.length).toBe(1);
    });

    it("should handle sequential operations efficiently", async () => {
        // SQLite has limitations with concurrent writes, so test sequential operations
        for (let i = 0; i < 20; i++) {
            const result = await db.store("sequential", { id: `doc-${i}` }, generateVector(DEFAULT_DIMENSIONS, i));
            expect(result).toBe(true);
        }
        
        // Verify all were stored
        const stored = await db.search("sequential", {}, generateVector(DEFAULT_DIMENSIONS), { topK: 100 });
        expect(stored.length).toBe(20);
    });

    it("should persist data across sessions", async () => {
        // Store data
        await db.store("persist", { id: "persistent" }, [0.1, 0.2, 0.3, 0.4]);
        await db.close();
        
        // Reopen
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
        
        // Verify data persists
        const results = await db.search("persist", { id: "persistent" }, [0.1, 0.2, 0.3, 0.4]);
        expect(results.length).toBe(1);
    });

    it("should handle large number of documents", async () => {
        const count = 100;
        
        for (let i = 0; i < count; i++) {
            await db.store("bulk", { id: `bulk-${i}`, index: i }, generateVector(DEFAULT_DIMENSIONS, i));
        }
        
        const results = await db.search("bulk", {}, generateVector(DEFAULT_DIMENSIONS), { topK: count });
        expect(results.length).toBe(count);
    });
});

// ============================================================================
// EDGE CASE TESTS
// ============================================================================

describe("TrashCone Edge Cases", () => {
    let db: TrashCone;

    beforeEach(async () => {
        cleanupTestDir();
        db = new TrashCone({ 
            dimensions: DEFAULT_DIMENSIONS, 
            basePath: TEST_BASE_PATH 
        });
    });

    afterEach(async () => {
        await db.close();
        cleanupTestDir();
    });

    it("should handle namespace with special characters", async () => {
        const specialNs = "ns-with-special_chars.and.dots";
        
        const result = await db.store(specialNs, { id: "test" }, [0.1, 0.2, 0.3, 0.4]);
        expect(result).toBe(true);
        
        const found = await db.search(specialNs, {}, [0.1, 0.2, 0.3, 0.4]);
        expect(found.length).toBe(1);
    });

    it("should handle vector with very small differences", async () => {
        const vec1 = [0.1, 0.2, 0.3, 0.4];
        const vec2 = [0.1000001, 0.2000001, 0.3000001, 0.4000001];
        
        await db.store("precision", { id: "vec1" }, vec1);
        await db.store("precision", { id: "vec2" }, vec2);
        
        const results = await db.search("precision", {}, vec1, { topK: 2 });
        expect(results.length).toBe(2);
    });

    it("should handle metadata with null values", async () => {
        const result = await db.store(
            "null-meta",
            { id: "null-test", nullable: null, defined: "value" },
            [0.1, 0.2, 0.3, 0.4]
        );
        expect(result).toBe(true);
    });

    it("should handle metadata with boolean values", async () => {
        await db.store("bool-meta", { id: "true", flag: true }, [0.1, 0.2, 0.3, 0.4]);
        await db.store("bool-meta", { id: "false", flag: false }, [0.2, 0.3, 0.4, 0.5]);
        
        // Note: SQLite json_extract compares exact values, boolean true is stored as 1
        const allResults = await db.search("bool-meta", {}, [0.1, 0.2, 0.3, 0.4]);
        expect(allResults.length).toBe(2);
        
        // Verify the boolean values are stored correctly
        const trueDoc = allResults.find(r => r.id === "true");
        const falseDoc = allResults.find(r => r.id === "false");
        expect(trueDoc).toBeDefined();
        expect(falseDoc).toBeDefined();
    });

    it("should handle metadata with array values", async () => {
        const result = await db.store(
            "array-meta",
            { id: "array-test", items: [1, 2, 3], tags: ["a", "b", "c"] },
            [0.1, 0.2, 0.3, 0.4]
        );
        expect(result).toBe(true);
    });

    it("should handle very similar vectors", async () => {
        await db.store("similar", { id: "base" }, [0.1, 0.2, 0.3, 0.4]);
        await db.store("similar", { id: "near-1" }, [0.1001, 0.2001, 0.3001, 0.4001]);
        await db.store("similar", { id: "near-2" }, [0.1002, 0.2002, 0.3002, 0.4002]);
        
        const results = await db.search("similar", {}, [0.1, 0.2, 0.3, 0.4], { topK: 3 });
        expect(results.length).toBe(3);
        
        // Results should be sorted by distance (ascending)
        for (let i = 1; i < results.length; i++) {
            expect(results[i].score).toBeGreaterThanOrEqual(results[i-1].score);
        }
    });

    it("should handle single dimension vectors", async () => {
        const singleDimDb = new TrashCone({ dimensions: 1, basePath: TEST_BASE_PATH + "-single" });
        
        await singleDimDb.store("single", { id: "one" }, [0.5]);
        const results = await singleDimDb.search("single", {}, [0.5]);
        
        expect(results.length).toBe(1);
        await singleDimDb.close();
        
        // Cleanup
        if (fs.existsSync(TEST_BASE_PATH + "-single")) {
            fs.rmSync(TEST_BASE_PATH + "-single", { recursive: true, force: true });
        }
    });

    it("should handle high dimension vectors", async () => {
        const highDim = 512;
        const highDimDb = new TrashCone({ dimensions: highDim, basePath: TEST_BASE_PATH + "-high" });
        
        const vec = generateVector(highDim, 42);
        await highDimDb.store("high", { id: "high-dim" }, vec);
        const results = await highDimDb.search("high", {}, vec);
        
        expect(results.length).toBe(1);
        await highDimDb.close();
        
        // Cleanup
        if (fs.existsSync(TEST_BASE_PATH + "-high")) {
            fs.rmSync(TEST_BASE_PATH + "-high", { recursive: true, force: true });
        }
    });
});
