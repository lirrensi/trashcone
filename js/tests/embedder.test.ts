/**
 * Embedder Class Tests
 * 
 * Tests the Embedder class functionality without actual embeddings.
 * These tests focus on configuration and behavior, not actual embedding.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock Piscina - use a factory function that returns a class
vi.mock("piscina", () => {
    return {
        Piscina: class MockPiscina {
            run = vi.fn().mockImplementation(async (params: { text: string; model: string; dtype: string }) => {
                const model = params.model;
                let dimensions = 384;
                
                // Match model patterns
                if (model.includes("MiniLM")) {
                    dimensions = 384;
                } else if (model.includes("arctic-embed-l")) {
                    dimensions = 1024;
                } else if (model.includes("arctic-embed-m")) {
                    dimensions = 768;
                } else if (model.includes("bge-large")) {
                    dimensions = 1024;
                } else if (model.includes("bge-base")) {
                    dimensions = 768;
                } else if (model.includes("bge-small")) {
                    dimensions = 384;
                }

                const embedding = Array.from({ length: dimensions }, (_, i) =>
                    Math.sin(i * 0.1) * 0.5
                );

                return { success: true, embedding };
            });
            destroy = vi.fn().mockResolvedValue(undefined);
            threads: any[] = [];
        },
    };
});

// Import after mocking
import { Embedder } from "../dist/index.js";

// ============================================================================
// CONSTRUCTOR TESTS
// ============================================================================

describe("Embedder Constructor", () => {
    it("should create instance with default config", () => {
        const embedder = new Embedder();
        expect(embedder).toBeInstanceOf(Embedder);
        embedder.close();
    });

    it("should create instance with custom model", () => {
        const embedder = new Embedder({
            model: "Snowflake/snowflake-arctic-embed-l-v2.0"
        });
        expect(embedder).toBeInstanceOf(Embedder);
        embedder.close();
    });

    it("should create instance with custom dtype", () => {
        const embedder = new Embedder({ dtype: "fp16" });
        expect(embedder).toBeInstanceOf(Embedder);
        embedder.close();
    });

    it("should create instance with custom maxThreads", () => {
        const embedder = new Embedder({ maxThreads: 4 });
        expect(embedder).toBeInstanceOf(Embedder);
        embedder.close();
    });

    it("should create instance with explicit dimensions", () => {
        const embedder = new Embedder({ dimensions: 512 });
        expect(embedder).toBeInstanceOf(Embedder);
        embedder.close();
    });

    it("should create instance with all custom options", () => {
        const embedder = new Embedder({
            model: "BAAI/bge-large-en-v1.5",
            dtype: "int8",
            dimensions: 1024,
            maxThreads: 8,
        });
        expect(embedder).toBeInstanceOf(Embedder);
        embedder.close();
    });

    it("should accept empty config object", () => {
        const embedder = new Embedder({});
        expect(embedder).toBeInstanceOf(Embedder);
        embedder.close();
    });
});

// ============================================================================
// GETDIMENSIONS TESTS
// ============================================================================

describe("Embedder.getDimensions()", () => {
    it("should return 384 for default model (Xenova/all-MiniLM-L6-v2)", () => {
        const embedder = new Embedder();
        expect(embedder.getDimensions()).toBe(384);
        embedder.close();
    });

    it("should return 384 for Xenova/all-MiniLM-L12-v2", () => {
        const embedder = new Embedder({ model: "Xenova/all-MiniLM-L12-v2" });
        expect(embedder.getDimensions()).toBe(384);
        embedder.close();
    });

    it("should return 1024 for Snowflake/snowflake-arctic-embed-l-v2.0", () => {
        const embedder = new Embedder({
            model: "Snowflake/snowflake-arctic-embed-l-v2.0"
        });
        expect(embedder.getDimensions()).toBe(1024);
        embedder.close();
    });

    it("should return 768 for Snowflake/snowflake-arctic-embed-m-v2.0", () => {
        const embedder = new Embedder({
            model: "Snowflake/snowflake-arctic-embed-m-v2.0"
        });
        expect(embedder.getDimensions()).toBe(768);
        embedder.close();
    });

    it("should return 384 for Snowflake/snowflake-arctic-embed-s-v2.0", () => {
        const embedder = new Embedder({
            model: "Snowflake/snowflake-arctic-embed-s-v2.0"
        });
        expect(embedder.getDimensions()).toBe(384);
        embedder.close();
    });

    it("should return 384 for BAAI/bge-small-en-v1.5", () => {
        const embedder = new Embedder({ model: "BAAI/bge-small-en-v1.5" });
        expect(embedder.getDimensions()).toBe(384);
        embedder.close();
    });

    it("should return 768 for BAAI/bge-base-en-v1.5", () => {
        const embedder = new Embedder({ model: "BAAI/bge-base-en-v1.5" });
        expect(embedder.getDimensions()).toBe(768);
        embedder.close();
    });

    it("should return 1024 for BAAI/bge-large-en-v1.5", () => {
        const embedder = new Embedder({ model: "BAAI/bge-large-en-v1.5" });
        expect(embedder.getDimensions()).toBe(1024);
        embedder.close();
    });

    it("should return default 384 for unknown model", () => {
        const embedder = new Embedder({ model: "unknown/model-name" });
        expect(embedder.getDimensions()).toBe(384);
        embedder.close();
    });

    it("should use explicit dimensions over auto-detected", () => {
        const embedder = new Embedder({
            model: "Xenova/all-MiniLM-L6-v2",
            dimensions: 512
        });
        expect(embedder.getDimensions()).toBe(512);
        embedder.close();
    });

    it("should use explicit dimensions for unknown model", () => {
        const embedder = new Embedder({
            model: "unknown/model-name",
            dimensions: 256
        });
        expect(embedder.getDimensions()).toBe(256);
        embedder.close();
    });
});

// ============================================================================
// EMBED TESTS
// ============================================================================

describe("Embedder.embed()", () => {
    let embedder: Embedder;

    beforeEach(() => {
        embedder = new Embedder();
    });

    afterEach(async () => {
        await embedder.close();
    });

    it("should return an array of numbers", async () => {
        const result = await embedder.embed("test text");
        expect(Array.isArray(result)).toBe(true);
        expect(result.every(v => typeof v === "number")).toBe(true);
    });

    it("should return vector of correct dimensions", async () => {
        const result = await embedder.embed("test text");
        expect(result.length).toBe(384);
    });

    it("should handle empty string", async () => {
        const result = await embedder.embed("");
        expect(Array.isArray(result)).toBe(true);
        expect(result.length).toBe(384);
    });

    it("should handle single word", async () => {
        const result = await embedder.embed("hello");
        expect(Array.isArray(result)).toBe(true);
        expect(result.length).toBe(384);
    });

    it("should handle long text", async () => {
        const longText = "This is a very long text. ".repeat(100);
        const result = await embedder.embed(longText);
        expect(Array.isArray(result)).toBe(true);
        expect(result.length).toBe(384);
    });

    it("should handle special characters", async () => {
        const specialText = "Hello! @#$%^&*() \n\t\r special \"quotes\" and 'apostrophes'";
        const result = await embedder.embed(specialText);
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle unicode and emoji", async () => {
        const unicodeText = "Hello \u{1F600} \u{1F4A9} \u4E2D\u6587 \u0627\u0644\u0639\u0631\u0628\u064A\u0629";
        const result = await embedder.embed(unicodeText);
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle multiple consecutive embed calls", async () => {
        const texts = ["first", "second", "third"];

        for (const text of texts) {
            const result = await embedder.embed(text);
            expect(Array.isArray(result)).toBe(true);
            expect(result.length).toBe(384);
        }
    });

    it("should handle concurrent embed calls", async () => {
        const promises = Array.from({ length: 10 }, (_, i) =>
            embedder.embed(`text ${i}`)
        );

        const results = await Promise.all(promises);

        results.forEach(result => {
            expect(Array.isArray(result)).toBe(true);
            expect(result.length).toBe(384);
        });
    });
});

// ============================================================================
// CLOSE TESTS
// ============================================================================

describe("Embedder.close()", () => {
    it("should resolve without error", async () => {
        const embedder = new Embedder();
        await expect(embedder.close()).resolves.toBeUndefined();
    });

    it("should be callable multiple times", async () => {
        const embedder = new Embedder();
        await embedder.close();
        await expect(embedder.close()).resolves.toBeUndefined();
    });

    it("should allow close before any embed calls", async () => {
        const embedder = new Embedder();
        await expect(embedder.close()).resolves.toBeUndefined();
    });

    it("should allow close after embed calls", async () => {
        const embedder = new Embedder();
        await embedder.embed("test");
        await expect(embedder.close()).resolves.toBeUndefined();
    });
});

// ============================================================================
// CUSTOM MODEL TESTS
// ============================================================================

describe("Embedder with custom models", () => {
    it("should work with Snowflake model config", async () => {
        const embedder = new Embedder({
            model: "Snowflake/snowflake-arctic-embed-l-v2.0",
            dtype: "q8",
        });

        expect(embedder.getDimensions()).toBe(1024);

        const result = await embedder.embed("test");
        expect(result.length).toBe(1024);

        await embedder.close();
    });

    it("should work with BGE model config", async () => {
        const embedder = new Embedder({
            model: "BAAI/bge-large-en-v1.5",
            dtype: "fp32",
        });

        expect(embedder.getDimensions()).toBe(1024);

        const result = await embedder.embed("test");
        expect(result.length).toBe(1024);

        await embedder.close();
    });

    it("should work with explicit dimensions for unknown model", async () => {
        const embedder = new Embedder({
            model: "custom/unknown-model",
            dimensions: 512,
        });

        expect(embedder.getDimensions()).toBe(512);

        await embedder.close();
    });

    it("should handle different dtype values", async () => {
        const dtypes = ["fp32", "fp16", "q8", "q4", "int8"] as const;

        for (const dtype of dtypes) {
            const embedder = new Embedder({ dtype });
            const result = await embedder.embed("test");
            expect(Array.isArray(result)).toBe(true);
            await embedder.close();
        }
    });
});

// ============================================================================
// EDGE CASE TESTS
// ============================================================================

describe("Embedder edge cases", () => {
    let embedder: Embedder;

    beforeEach(() => {
        embedder = new Embedder();
    });

    afterEach(async () => {
        await embedder.close();
    });

    it("should handle text with only whitespace", async () => {
        const result = await embedder.embed("   \t\n   ");
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle text with control characters", async () => {
        const controlChars = "test\x00\x01\x02\x03text";
        const result = await embedder.embed(controlChars);
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle very long single word", async () => {
        const longWord = "a".repeat(10000);
        const result = await embedder.embed(longWord);
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle mixed language text", async () => {
        const mixed = "Hello world 你好世界 مرحبا بالعالم Привет мир";
        const result = await embedder.embed(mixed);
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle code snippets", async () => {
        const code = `
            function hello() {
                console.log("Hello, World!");
                return 42;
            }
        `;
        const result = await embedder.embed(code);
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle JSON strings", async () => {
        const json = JSON.stringify({ key: "value", nested: { array: [1, 2, 3] } });
        const result = await embedder.embed(json);
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle markdown", async () => {
        const markdown = `
            # Header
            ## Subheader
            - List item 1
            - List item 2
            [Link](https://example.com)
            **Bold** and *italic*
        `;
        const result = await embedder.embed(markdown);
        expect(Array.isArray(result)).toBe(true);
    });

    it("should handle HTML", async () => {
        const html = "<div><p>Hello</p><span class='test'>World</span></div>";
        const result = await embedder.embed(html);
        expect(Array.isArray(result)).toBe(true);
    });
});

// ============================================================================
// TYPE TESTS
// ============================================================================

describe("Embedder types", () => {
    it("should implement Embedder interface", () => {
        const embedder = new Embedder();

        expect(typeof embedder.embed).toBe("function");
        expect(typeof embedder.getDimensions).toBe("function");
        expect(typeof embedder.close).toBe("function");

        embedder.close();
    });

    it("should have correct return type for embed", async () => {
        const embedder = new Embedder();
        const result: number[] = await embedder.embed("test");

        expect(Array.isArray(result)).toBe(true);

        await embedder.close();
    });
});
