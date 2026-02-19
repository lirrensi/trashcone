import TrashCone, { VectorMetadata } from "./trashcone";
import fs from "fs";
import path from "path";

// Test configuration
const TEST_CONFIG = {
    path: "./test-trashcone-direct",
    dimensions: 384,
    namespace: "test-docs",
};

// Generate a random vector of specified dimensions
function generateRandomVector(dimensions: number): number[] {
    return Array.from({ length: dimensions }, () => Math.random() * 2 - 1);
}

// Clean up test directory
function cleanupTestDir() {
    if (fs.existsSync(TEST_CONFIG.path)) {
        fs.rmSync(TEST_CONFIG.path, { recursive: true, force: true });
    }
}

async function testTrashConeDirect() {
    console.log("🚀 Starting TrashCone Direct Class Test...\n");

    // Clean up any previous test data
    cleanupTestDir();

    // Create TrashCone instance
    const store = new TrashCone({
        basePath: TEST_CONFIG.path,
        dimensions: TEST_CONFIG.dimensions,
    });

    try {
        // Test 1: Store vectors
        console.log("📝 Test 1: Storing vectors...");

        const testDocs: Array<{ doc: VectorMetadata; vec: number[] }> = [
            {
                doc: {
                    id: "doc-1",
                    title: "First Test Document",
                    content: "This is the content of the first test document",
                    category: "science",
                    priority: 1,
                },
                vec: generateRandomVector(TEST_CONFIG.dimensions),
            },
            {
                doc: {
                    id: "doc-2",
                    title: "Second Test Document",
                    content: "This is the content of the second test document",
                    category: "science",
                    priority: 2,
                },
                vec: generateRandomVector(TEST_CONFIG.dimensions),
            },
            {
                doc: {
                    id: "doc-3",
                    title: "Third Test Document",
                    content: "This is completely different content",
                    category: "literature",
                    priority: 1,
                },
                vec: generateRandomVector(TEST_CONFIG.dimensions),
            },
        ];

        // Store all documents
        for (let i = 0; i < testDocs.length; i++) {
            const { doc, vec } = testDocs[i];
            const success = await store.store(TEST_CONFIG.namespace, doc, vec);
            console.log(`  ✅ Stored document "${doc.title}": ${success ? "SUCCESS" : "FAILED"}`);
        }

        console.log("\n📊 All documents stored successfully!\n");

        // Test 2: Search all documents
        console.log("🔍 Test 2: Searching all documents...");

        const searchVec = generateRandomVector(TEST_CONFIG.dimensions);
        const allResults = await store.search(
            TEST_CONFIG.namespace,
            {}, // No filter
            searchVec,
            { topK: 10 },
        );

        console.log(`  ✅ Found ${allResults.length} total documents:`);
        allResults.forEach((result, index) => {
            console.log(`    ${index + 1}. ID: ${result._id}, Score: ${result._score.toFixed(4)}`);
            console.log(`       Title: "${result.title}"`);
            console.log(`       Category: ${result.category}, Priority: ${result.priority}\n`);
        });

        // Test 3: Search by category filter
        console.log('🔍 Test 3: Searching with category filter (category="science")...');

        const scienceResults = await store.search(TEST_CONFIG.namespace, { category: "science" }, searchVec, {
            topK: 10,
        });

        console.log(`  ✅ Found ${scienceResults.length} science documents:`);
        scienceResults.forEach((result, index) => {
            console.log(`    ${index + 1}. ID: ${result._id}, Score: ${result._score.toFixed(4)}`);
            console.log(`       Title: "${result.title}", Category: ${result.category}\n`);
        });

        // Test 4: Search by priority filter
        console.log("🔍 Test 4: Searching with priority filter (priority=1)...");

        const priorityResults = await store.search(TEST_CONFIG.namespace, { priority: 1 }, searchVec, { topK: 10 });

        console.log(`  ✅ Found ${priorityResults.length} priority-1 documents:`);
        priorityResults.forEach((result, index) => {
            console.log(`    ${index + 1}. ID: ${result._id}, Score: ${result._score.toFixed(4)}`);
            console.log(`       Title: "${result.title}", Priority: ${result.priority}\n`);
        });

        // Test 5: Search by specific ID (if we have results)
        if (allResults.length > 0) {
            console.log("🔍 Test 5: Searching by specific document ID...");

            const targetId = allResults[0]._id;
            const idResults = await store.search(TEST_CONFIG.namespace, { _id: targetId }, searchVec, { topK: 1 });

            console.log(`  ✅ Found ${idResults.length} document(s) with ID ${targetId}:`);
            if (idResults.length > 0) {
                console.log(`       Title: "${idResults[0].title}"`);
                console.log(`       Content: "${idResults[0].content}"\n`);
            }
        }

        // Test 6: Delete by category
        console.log('🗑️ Test 6: Deleting documents with category="literature"...');

        const deleteSuccess = await store.delete(TEST_CONFIG.namespace, { category: "literature" });
        console.log(`  ✅ Delete operation: ${deleteSuccess ? "SUCCESS" : "FAILED"}\n`);

        // Test 7: Verify deletion
        console.log("🔍 Test 7: Verifying deletion (searching remaining documents)...");

        const remainingResults = await store.search(TEST_CONFIG.namespace, {}, searchVec, { topK: 10 });

        console.log(`  ✅ Remaining documents: ${remainingResults.length}`);
        remainingResults.forEach((result, index) => {
            console.log(`    ${index + 1}. ID: ${result._id}, Category: ${result.category}`);
            console.log(`       Title: "${result.title}"\n`);
        });

        // Test 8: Delete by specific ID
        if (remainingResults.length > 0) {
            console.log("🗑️ Test 8: Deleting by specific ID...");

            const targetId = remainingResults[0]._id;
            const deleteByIdSuccess = await store.delete(TEST_CONFIG.namespace, { _id: targetId });
            console.log(`  ✅ Delete by ID operation: ${deleteByIdSuccess ? "SUCCESS" : "FAILED"}\n`);

            // Final check
            const finalResults = await store.search(TEST_CONFIG.namespace, {}, searchVec, { topK: 10 });
            console.log(`  📊 Final remaining documents: ${finalResults.length}`);
        }

        console.log("🎉 All TrashCone direct tests completed successfully!");
    } catch (error) {
        console.error("❌ Test failed with error:", error);
        console.error("Error details:", error);
    } finally {
        // Clean up
        await store.close();
        console.log("\n🧹 TrashCone instance closed");

        console.log(`💡 Test database created at: ${path.resolve(TEST_CONFIG.path)}`);
        console.log("   You can inspect the database or delete the directory");
    }
}

// Run the test
testTrashConeDirect().catch(console.error);
