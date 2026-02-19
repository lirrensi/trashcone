import { TrashCone, VectorMetadata } from "./index.js";
import fs from "fs";

const TEST_CONFIG = {
    path: "./test-trashcone",
    dimensions: 4,
    namespace: "test-docs",
};

function generateRandomVector(dimensions: number): number[] {
    return Array.from({ length: dimensions }, () => Math.random() * 2 - 1);
}

function cleanupTestDir() {
    if (fs.existsSync(TEST_CONFIG.path)) {
        fs.rmSync(TEST_CONFIG.path, { recursive: true, force: true });
    }
}

async function runTests() {
    console.log("Starting TrashCone Tests...\n");

    cleanupTestDir();

    const db = new TrashCone({
        basePath: TEST_CONFIG.path,
        dimensions: TEST_CONFIG.dimensions,
    });

    try {
        // Test 1: Store
        console.log("Test 1: Store documents...");
        const vec1 = [0.1, 0.2, 0.3, 0.4];
        const vec2 = [0.5, 0.6, 0.7, 0.8];

        const ok1 = await db.store(TEST_CONFIG.namespace, { id: "doc-1", title: "First" }, vec1);
        const ok2 = await db.store(TEST_CONFIG.namespace, { id: "doc-2", title: "Second" }, vec2);

        console.log(`  doc-1: ${ok1 ? "OK" : "FAIL"}`);
        console.log(`  doc-2: ${ok2 ? "OK" : "FAIL"}`);

        // Test 2: Search
        console.log("\nTest 2: Search all...");
        const results = await db.search(TEST_CONFIG.namespace, {}, vec1, { topK: 10 });
        console.log(`  Found ${results.length} results`);
        results.forEach((r, i) => {
            console.log(`  ${i + 1}. score=${r.score?.toFixed(4)}, id=${r.id}, title=${r.title}`);
        });

        // Test 3: Search with filter
        console.log("\nTest 3: Search with filter (id=doc-1)...");
        const filtered = await db.search(TEST_CONFIG.namespace, { id: "doc-1" }, vec1, { topK: 10 });
        console.log(`  Found ${filtered.length} results`);
        filtered.forEach((r, i) => {
            console.log(`  ${i + 1}. score=${r.score?.toFixed(4)}, id=${r.id}`);
        });

        // Test 4: Delete
        console.log("\nTest 4: Delete doc-1...");
        const deleted = await db.delete(TEST_CONFIG.namespace, { id: "doc-1" });
        console.log(`  Deleted: ${deleted ? "OK" : "FAIL"}`);

        // Test 5: Verify deletion
        console.log("\nTest 5: Verify deletion...");
        const remaining = await db.search(TEST_CONFIG.namespace, {}, vec1, { topK: 10 });
        console.log(`  Remaining: ${remaining.length} documents`);
        remaining.forEach((r, i) => {
            console.log(`  ${i + 1}. id=${r.id}, title=${r.title}`);
        });

        console.log("\nAll tests completed!");
    } finally {
        await db.close();
        console.log("\nDatabase closed.");
    }
}

runTests().catch(console.error);
