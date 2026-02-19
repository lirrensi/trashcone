import Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";

interface VectorMetadata {
    [key: string]: unknown;
}

interface SearchResult {
    [key: string]: unknown;
    score: number;
}

interface OperationResult {
    success: boolean;
    [key: string]: unknown;
}

interface WorkerParams {
    action: "store" | "search" | "delete" | "cleanup";
    basePath: string;
    namespace: string;
    dimensions: number;
    vec?: number[];
    doc?: VectorMetadata;
    where?: VectorMetadata;
    options?: Record<string, unknown>;
}

let db: Database.Database | null = null;

function getDatabase(basePath: string, dimensions: number): Database.Database {
    if (!db) {
        db = new Database(`${basePath}/vectors.db`);

        sqliteVec.load(db);

        db.pragma("journal_mode = WAL");
        db.pragma("synchronous = NORMAL");
        db.pragma("busy_timeout = 5000");

        db.exec(`
            CREATE TABLE IF NOT EXISTS documents (
                vec_row_id INTEGER PRIMARY KEY AUTOINCREMENT,
                namespace TEXT NOT NULL,
                doc TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS idx_namespace ON documents(namespace);

            CREATE VIRTUAL TABLE IF NOT EXISTS vectors USING vec0(
                embedding float[${dimensions}] distance_metric=cosine
            );
        `);
    }
    return db;
}

function buildWhereClause(where: VectorMetadata = {}): { clause: string; params: unknown[] } {
    const whereClauses: string[] = [];
    const params: unknown[] = [];

    if (where.vec_row_id !== undefined) {
        whereClauses.push(`vec_row_id = ?`);
        params.push(where.vec_row_id);
        const clause = `AND ${whereClauses.join(" AND ")}`;
        return { clause, params };
    }

    for (const [key, value] of Object.entries(where)) {
        if (key === "vec_row_id") continue;
        whereClauses.push(`json_extract(doc, ?) = ?`);
        params.push(`$.${key}`, value);
    }

    const clause = whereClauses.length > 0 ? `AND ${whereClauses.join(" AND ")}` : "";
    return { clause, params };
}

function storeOp(database: Database.Database, namespace: string, doc: VectorMetadata, vec: number[]): OperationResult {
    try {
        const insertDoc = database.prepare(`
            INSERT INTO documents (namespace, doc)
            VALUES (?, ?)
        `);
        const docResult = insertDoc.run(namespace, JSON.stringify(doc));
        const docId = docResult.lastInsertRowid;

        const insertVec = database.prepare(`
            INSERT INTO vectors (rowid, embedding)
            VALUES (?, ?)
        `);
        insertVec.run(BigInt(docId as number), new Float32Array(vec));

        return { success: true, id: docId };
    } catch (error: unknown) {
        return { success: false, error: (error as Error).message };
    }
}

function deleteOp(database: Database.Database, namespace: string, where: VectorMetadata): OperationResult {
    try {
        const { clause, params } = buildWhereClause(where);

        const getIds = database.prepare(`
            SELECT vec_row_id FROM documents
            WHERE namespace = ? ${clause}
        `);
        const ids = getIds.all(namespace, ...params) as { vec_row_id: number }[];

        if (ids.length === 0) {
            return { success: true, deleted: 0 };
        }

        const deleteDocs = database.prepare(`
            DELETE FROM documents
            WHERE vec_row_id IN (${ids.map(() => "?").join(",")})
        `);
        const docsResult = deleteDocs.run(...ids.map(row => row.vec_row_id));

        const deleteVecs = database.prepare(`
            DELETE FROM vectors
            WHERE rowid IN (${ids.map(() => "?").join(",")})
        `);
        deleteVecs.run(...ids.map(row => row.vec_row_id));

        return { success: true, deleted: docsResult.changes };
    } catch (error: unknown) {
        return { success: false, error: (error as Error).message };
    }
}

function searchOp(
    database: Database.Database,
    namespace: string,
    where: VectorMetadata,
    vec: number[],
    topK: number = 10,
): SearchResult[] {
    try {
        const { clause, params } = buildWhereClause(where);

        if (clause) {
            const getMatchingIds = database.prepare(`
                SELECT vec_row_id FROM documents
                WHERE namespace = ? ${clause}
            `);
            const matchingIds = getMatchingIds.all(namespace, ...params) as { vec_row_id: number }[];

            if (matchingIds.length === 0) {
                return [];
            }

            const idPlaceholders = matchingIds.map(() => "?").join(",");
            const idValues = matchingIds.map(row => BigInt(row.vec_row_id));

            const searchVectors = database.prepare(`
                SELECT
                    v.distance as score,
                    d.doc
                FROM vectors v
                JOIN documents d ON v.rowid = d.vec_row_id
                WHERE v.embedding MATCH ?
                AND k = ?
                AND v.rowid IN (${idPlaceholders})
                AND d.namespace = ?
                ORDER BY v.distance
            `);

            const results = searchVectors.all(new Float32Array(vec), topK, ...idValues, namespace) as { score: number; doc: string }[];

            return results.map(row => {
                const docData = JSON.parse(row.doc) as Record<string, unknown>;
                return { ...docData, score: row.score };
            });
        } else {
            const searchVectors = database.prepare(`
                SELECT
                    v.distance as score,
                    d.doc
                FROM vectors v
                JOIN documents d ON v.rowid = d.vec_row_id
                WHERE v.embedding MATCH ?
                AND k = ?
                AND d.namespace = ?
                ORDER BY v.distance
            `);

            const results = searchVectors.all(new Float32Array(vec), topK, namespace) as { score: number; doc: string }[];

            return results.map(row => {
                const docData = JSON.parse(row.doc) as Record<string, unknown>;
                return { ...docData, score: row.score };
            });
        }
    } catch (error: unknown) {
        return [];
    }
}

export default async function ({
    action,
    basePath,
    namespace,
    dimensions,
    vec,
    doc,
    where,
    options,
}: WorkerParams): Promise<OperationResult | SearchResult[]> {
    const database = getDatabase(basePath, dimensions);

    switch (action) {
        case "store":
            return storeOp(database, namespace, doc!, vec!);
        case "delete":
            return deleteOp(database, namespace, where!);
        case "search":
            return searchOp(database, namespace, where ?? {}, vec!, (options?.topK as number) ?? 10);
        case "cleanup":
            database.close();
            db = null;
            return { success: true };
        default:
            throw new Error(`Unknown action: ${action}`);
    }
}
