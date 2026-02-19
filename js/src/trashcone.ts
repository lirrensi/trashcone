import { Piscina } from "piscina";
import path from "path";
import { promises as fs } from "fs";
import { fileURLToPath } from "url";

export interface TrashConeConfig {
    basePath?: string;
    dimensions: number;
    embedder?: Embedder;
}

export interface Embedder {
    embed(text: string): Promise<number[]>;
}

export interface VectorMetadata {
    [key: string]: unknown;
}

export interface WorkerMessage {
    action: "store" | "search" | "delete" | "cleanup";
    basePath: string;
    namespace: string;
    dimensions: number;
    vec?: number[];
    doc?: VectorMetadata;
    where?: VectorMetadata;
    options: Record<string, unknown>;
}

export interface SearchResult {
    score: number;
    [key: string]: unknown;
}

export interface OperationResult {
    success: boolean;
    [key: string]: unknown;
}

export interface SearchOptions {
    topK?: number;
}

export class TrashCone {
    private readonly basePath: string;
    private readonly pool: Piscina;
    private readonly dimensions: number;
    private readonly embedder?: Embedder;

    constructor(config: TrashConeConfig) {
        this.basePath = config.basePath ?? path.join(process.cwd(), "trashcone");
        this.dimensions = config.dimensions;
        this.embedder = config.embedder;

        const currentDir = path.dirname(fileURLToPath(import.meta.url));

        this.pool = new Piscina({
            filename: path.join(currentDir, "trashcone-worker.js"),
            minThreads: 1,
            maxThreads: 4,
        });

        this._ensureDirectory();
    }

    private async _ensureDirectory(): Promise<void> {
        try {
            await fs.mkdir(this.basePath, { recursive: true });
        } catch (err: unknown) {
            if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
        }
    }

    async store(namespace: string, doc: VectorMetadata, vec: number[]): Promise<boolean> {
        const result = await this.pool.run({
            action: "store",
            basePath: this.basePath,
            namespace,
            dimensions: this.dimensions,
            vec,
            doc,
        } as WorkerMessage) as OperationResult;
        return result.success;
    }

    async storeText(namespace: string, doc: VectorMetadata, text: string): Promise<boolean> {
        if (!this.embedder) {
            throw new Error("storeText() requires an embedder to be configured. Pass embedder in TrashConeConfig.");
        }
        const vec = await this.embedder.embed(text);
        return this.store(namespace, doc, vec);
    }

    async search(
        namespace: string,
        where: VectorMetadata,
        vec: number[],
        options?: SearchOptions
    ): Promise<SearchResult[]> {
        return this.pool.run({
            action: "search",
            basePath: this.basePath,
            namespace,
            dimensions: this.dimensions,
            vec,
            where,
            options: { topK: options?.topK ?? 10 },
        } as WorkerMessage) as Promise<SearchResult[]>;
    }

    async delete(namespace: string, where: VectorMetadata): Promise<boolean> {
        const result = await this.pool.run({
            action: "delete",
            basePath: this.basePath,
            namespace,
            dimensions: this.dimensions,
            where,
        } as WorkerMessage) as OperationResult;
        return result.success;
    }

    async close(): Promise<void> {
        const cleanupPromises: Promise<unknown>[] = [];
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
                        // Ignore cleanup errors since we're shutting down
                    }),
            );
        }

        await Promise.allSettled(cleanupPromises);
        await new Promise(resolve => setTimeout(resolve, 100));
        await this.pool.destroy();
    }
}

export default TrashCone;
