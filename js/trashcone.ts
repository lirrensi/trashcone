import Piscina from "piscina";
import path from "path";
import { promises as fs } from "fs";
import { fileURLToPath } from "url";

export interface TrashConeConfig {
    basePath?: string;
    dimensions?: number;
}

export interface VectorMetadata {
    [key: string]: any;
}

export interface WorkerMessage {
    action: "store" | "search" | "delete" | "cleanup";
    basePath: string;
    namespace: string;
    dimensions: number;
    vec?: number[];
    doc?: VectorMetadata;
    where?: VectorMetadata;
    options: { [key: string]: any };
}

export interface SearchResult {
    score: number;
    [key: string]: any; // For any other document fields
}

export interface OperationResult {
    success: boolean;
    [key: string]: any;
}

export class TrashCone {
    private readonly basePath: string;
    private readonly pool: Piscina;
    private readonly dimensions: number;

    constructor(config: TrashConeConfig = {}) {
        this.basePath = config.basePath || path.join(process.cwd(), "trashcone");
        this.dimensions = config.dimensions || 384;

        // Detect if we're in a TypeScript runtime environment
        const isTypeScript =
            process.env.NODE_ENV === "development" ||
            process.argv[0].includes("tsx") ||
            process.argv[0].includes("ts-node") ||
            import.meta.url.endsWith(".ts");

        const workerExtension = isTypeScript ? ".ts" : ".js";

        const currentDir = path.dirname(fileURLToPath(import.meta.url));

        this.pool = new Piscina({
            filename: path.join(currentDir, `trashcone-worker${workerExtension}`),
            minThreads: 1,
            maxThreads: 4,
        });

        this._ensureDirectory();
    }

    private async _ensureDirectory(): Promise<void> {
        try {
            await fs.mkdir(this.basePath, { recursive: true });
        } catch (err: any) {
            if (err.code !== "EEXIST") throw err;
        }
    }

    async store(namespace: string, doc: VectorMetadata, vec: number[]): Promise<boolean> {
        const result = (await this.pool.run({
            action: "store",
            basePath: this.basePath,
            namespace,
            dimensions: this.dimensions,
            vec,
            doc,
        } as WorkerMessage)) as OperationResult;
        return result.success;
    }

    async search(namespace: string, where: VectorMetadata, vec: number[], options: any): Promise<SearchResult[]> {
        return this.pool.run({
            action: "search",
            basePath: this.basePath,
            namespace,
            dimensions: this.dimensions,
            vec,
            where, // Fix: use 'where' instead of 'doc'
            options,
        } as WorkerMessage) as Promise<SearchResult[]>;
    }

    async delete(namespace: string, where: VectorMetadata): Promise<boolean> {
        const result = (await this.pool.run({
            action: "delete",
            basePath: this.basePath,
            namespace,
            dimensions: this.dimensions,
            where,
        } as WorkerMessage)) as OperationResult;
        return result.success;
    }

    async close(): Promise<void> {
        // Send cleanup message to all workers
        const cleanupPromises: any = [];
        for (let i = 0; i < this.pool.threads.length; i++) {
            cleanupPromises.push(
                this.pool
                    .run({
                        action: "cleanup",
                        basePath: this.basePath,
                        namespace: "",
                        dimensions: this.dimensions,
                        options: {},
                    } as WorkerMessage)
                    .catch(() => {
                        // Ignore cleanup errors since we're shutting down anyway
                    }),
            );
        }

        // Wait for all cleanup messages to be processed
        await Promise.allSettled(cleanupPromises);

        // Small delay to ensure workers can finish cleanup
        await new Promise(resolve => setTimeout(resolve, 100));

        await this.pool.destroy();
    }
}

export default TrashCone;

// Example usage:
// import TrashCone from "./trashcone";
//
// async function example() {
//     const store = new TrashCone({ path: "./my_vectors" });
//
//     // Store some vectors
//     await store.store("documents", {
//         key: "doc1",
//         title: "First Document",
//         content: "This is the first document",
//     }, [0.1, 0.2, 0.3]);
//
//     await store.store("documents", {
//         key: "doc2",
//         title: "Second Document",
//         content: "This is the second document",
//     }, [0.4, 0.5, 0.6]);
//
//     await store.store("documents", {
//         key: "doc1",
//         title: "Another chunk from doc1",
//         content: "More content from first document",
//     }, [0.7, 0.8, 0.9]);
//
//     // Search for similar vectors
//     const results = await store.search("documents", {}, [0.1, 0.2, 0.3]);
//     console.log("Search results:", results);
//
//     // Search within specific key
//     const keyResults = await store.search("documents", { key: "doc1" }, [0.1, 0.2, 0.3]);
//     console.log("Key-specific results:", keyResults);
//
//     await store.close();
// }
