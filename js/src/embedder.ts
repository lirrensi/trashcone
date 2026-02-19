import { Piscina } from "piscina";
import path from "path";
import { fileURLToPath } from "url";

export interface EmbedderConfig {
    model?: string;       // Default: "Xenova/all-MiniLM-L6-v2"
    dtype?: string;       // Default: "q8"
    dimensions?: number;  // Override for custom models not in dimensionMap
    maxThreads?: number;  // Default: 2
}

interface EmbedderWorkerResult {
    success: boolean;
    embedding?: number[];
    error?: string;
}

/**
 * Built-in embedder that runs transformers.js in worker threads.
 * 
 * Usage:
 *   import { Embedder } from "trashcone-db";
 *   
 *   const embedder = new Embedder();
 *   const db = new TrashCone({ dimensions: 384, embedder });
 *   
 * Or with custom model:
 *   const embedder = new Embedder({ model: "Snowflake/snowflake-arctic-embed-l-v2.0" });
 *   const db = new TrashCone({ dimensions: 1024, embedder });
 */
export class Embedder {
    private readonly pool: Piscina;
    private readonly model: string;
    private readonly dtype: string;
    private readonly explicitDimensions?: number;

    constructor(config: EmbedderConfig = {}) {
        this.model = config.model ?? "Xenova/all-MiniLM-L6-v2";
        this.dtype = config.dtype ?? "q8";
        this.explicitDimensions = config.dimensions;

        const currentDir = path.dirname(fileURLToPath(import.meta.url));

        this.pool = new Piscina({
            filename: path.join(currentDir, "embedder-worker.js"),
            minThreads: 1,
            maxThreads: config.maxThreads ?? 2,
        });
    }

    /**
     * Embed text into a vector.
     * @param text - The text to embed
     * @returns A promise that resolves to the embedding vector
     */
    async embed(text: string): Promise<number[]> {
        const result = await this.pool.run({
            text,
            model: this.model,
            dtype: this.dtype,
        }) as EmbedderWorkerResult;

        if (!result.success) {
            throw new Error(result.error ?? "Embedding failed");
        }

        return result.embedding!;
    }

    /**
     * Get the expected embedding dimensions for the current model.
     * Common models:
     * - Xenova/all-MiniLM-L6-v2: 384
     * - Snowflake/snowflake-arctic-embed-l-v2.0: 1024
     */
    getDimensions(): number {
        // If user explicitly provided dimensions, use that
        if (this.explicitDimensions !== undefined) {
            return this.explicitDimensions;
        }

        const dimensionMap: Record<string, number> = {
            "Xenova/all-MiniLM-L6-v2": 384,
            "Xenova/all-MiniLM-L12-v2": 384,
            "Snowflake/snowflake-arctic-embed-l-v2.0": 1024,
            "Snowflake/snowflake-arctic-embed-m-v2.0": 768,
            "Snowflake/snowflake-arctic-embed-s-v2.0": 384,
            "BAAI/bge-small-en-v1.5": 384,
            "BAAI/bge-base-en-v1.5": 768,
            "BAAI/bge-large-en-v1.5": 1024,
        };

        return dimensionMap[this.model] ?? 384; // Default to 384 if unknown
    }

    /**
     * Gracefully shutdown the worker pool.
     */
    async close(): Promise<void> {
        await this.pool.destroy();
    }
}

export default Embedder;
