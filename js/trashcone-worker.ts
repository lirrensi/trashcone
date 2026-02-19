import Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";

// MAIN INTERFACES AS IN WORKER FILE
// =================================================
interface VectorMetadata {
    [key: string]: any;
}

interface SearchResult {
    [key: string]: any; // For any other document fields
    score: number;
}

interface OperationResult {
    success: boolean;
    [key: string]: any;
}

interface WorkerParams {
    action: "store" | "search" | "delete" | "cleanup";
    basePath: string;
    namespace: string;
    dimensions: number;
    vec?: number[];
    doc?: VectorMetadata;
    where?: VectorMetadata;
    options?: { [key: string]: any };
}

// LOCAL INTERFACES
// =================================================

let db: Database.Database | null = null;

function getDatabase(basePath: string, dimensions: number): Database.Database {
    if (!db) {
        db = new Database(`${basePath}/vectors.db`);

        try {
            sqliteVec.load(db);
            console.log("✅ sqlite-vec loaded successfully");
        } catch (e) {
            console.error("❌ Failed to load sqlite-vec:", e);
            throw new Error(`Cannot load sqlite-vec extension: ${e}`);
        }

        // Enable WAL mode for better concurrency
        db.pragma("journal_mode = WAL");
        db.pragma("synchronous = NORMAL");
        db.pragma("busy_timeout = 5000");

        try {
            // Create tables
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
            console.log("✅ Database tables created successfully");
        } catch (e) {
            console.error("❌ Failed to create tables:", e);
            throw new Error(`Cannot create tables: ${e}`);
        }
    }
    return db;
}

function buildWhereClause(where: VectorMetadata = {}): { clause: string; params: any[] } {
    const whereClauses: string[] = [];
    const params: any[] = [];

    // If _id or id is provided, use only that for targeting
    if (where.vec_row_id) {
        const idValue = where.vec_row_id;
        whereClauses.push(`vec_row_id = ?`);
        params.push(idValue);
        const clause = `AND ${whereClauses.join(" AND ")}`;
        return { clause, params };
    }

    // Otherwise, build clause from all other metadata fields
    for (const [key, value] of Object.entries(where)) {
        // Skip _id and id since we handled them above
        if (key === "vec_row_id") continue;

        // Handle metadata fields with JSON extraction
        whereClauses.push(`json_extract(doc, ?) = ?`);
        params.push(`$.${key}`, value);
    }

    const clause = whereClauses.length > 0 ? `AND ${whereClauses.join(" AND ")}` : "";
    return { clause, params };
}

function storeOp(database: Database.Database, namespace: string, doc: VectorMetadata, vec: number[]): OperationResult {
    try {
        console.log(`📝 Storing document in namespace: ${namespace}`);

        // Insert document first
        const insertDoc = database.prepare(`
            INSERT INTO documents (namespace, doc) 
            VALUES (?, ?)
        `);
        const docResult = insertDoc.run(namespace, JSON.stringify(doc));
        const docId = docResult.lastInsertRowid;

        console.log(`📝 Document inserted with ID: ${docId}`);

        // Insert vector using sqlite-vec proper format
        const insertVec = database.prepare(`
            INSERT INTO vectors (rowid, embedding) 
            VALUES (?, ?)
        `);
        insertVec.run(BigInt(docId as number), new Float32Array(vec));

        console.log(`📝 Vector inserted for document ID: ${docId}`);

        return { success: true, id: docId };
    } catch (error: any) {
        console.error("❌ Store error:", error.message);
        return { success: false, error: error.message };
    }
}

function deleteOp(database: Database.Database, namespace: string, where: VectorMetadata): OperationResult {
    try {
        const { clause, params } = buildWhereClause(where);

        // Fix: Select vec_row_id instead of id
        const getIds = database.prepare(`
            SELECT vec_row_id FROM documents 
            WHERE namespace = ? ${clause}
        `);
        const ids = getIds.all(namespace, ...params);

        if (ids.length === 0) {
            return { success: true, deleted: 0 };
        }

        // Fix: Use vec_row_id in WHERE clauses
        const deleteDocs = database.prepare(`
            DELETE FROM documents 
            WHERE vec_row_id IN (${ids.map(() => "?").join(",")})
        `);
        const docsResult = deleteDocs.run(...ids.map((row: any) => row.vec_row_id));

        // Fix: Delete from vectors using the correct field
        const deleteVecs = database.prepare(`
            DELETE FROM vectors 
            WHERE rowid IN (${ids.map(() => "?").join(",")})
        `);
        deleteVecs.run(...ids.map((row: any) => row.vec_row_id));

        return { success: true, deleted: docsResult.changes };
    } catch (error: any) {
        return { success: false, error: error.message };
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
            // First get matching document IDs based on WHERE conditions
            const getMatchingIds = database.prepare(`
                SELECT vec_row_id FROM documents 
                WHERE namespace = ? ${clause}
            `);
            const matchingIds = getMatchingIds.all(namespace, ...params);

            if (matchingIds.length === 0) {
                return [];
            }

            // Build the IN clause for vector similarity search
            const idPlaceholders = matchingIds.map(() => "?").join(",");
            const idValues = matchingIds.map((row: any) => BigInt(row.vec_row_id));

            // Use proper sqlite-vec syntax with k parameter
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

            const results = searchVectors.all(new Float32Array(vec), topK, ...idValues, namespace);

            // Transform results to include document fields and score
            return results.map((row: any) => {
                const docData = JSON.parse(row.doc);
                return {
                    ...docData,
                    score: row.score,
                };
            });
        } else {
            // No WHERE conditions, use direct query with k parameter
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

            const results = searchVectors.all(new Float32Array(vec), topK, namespace);

            // Transform results to include document fields and score
            return results.map((row: any) => {
                const docData = JSON.parse(row.doc);
                return {
                    ...docData,
                    score: row.score,
                };
            });
        }
    } catch (error: any) {
        console.error("Search error:", error.message);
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
            // Fix: use 'where' parameter instead of 'doc' for search filters
            return searchOp(database, namespace, where || {}, vec!, options?.topK ?? 10);
        case "cleanup":
            database.close();
            return { success: true };
        default:
            throw new Error(`Unknown action: ${action}`);
    }
}
