export type CloudBackupMetadata = {
  revision: number;
  updatedAt: number;
  byteSize: number;
  etag: string;
};

type CloudBackupRow = CloudBackupMetadata & {
  objectKey: string;
};

type JournalRuntimeEnv = {
  DB?: D1Database;
  JOURNAL_ASSETS?: R2Bucket;
};

let schemaPromise: Promise<void> | null = null;

function runtimeBindings() {
  return (globalThis as typeof globalThis & { __SHIYUE_RUNTIME_ENV__?: JournalRuntimeEnv }).__SHIYUE_RUNTIME_ENV__ ?? {};
}

export function getCloudStorage() {
  const bindings = runtimeBindings();
  if (!bindings.DB || !bindings.JOURNAL_ASSETS) {
    throw new Error("Cloud persistence bindings are unavailable");
  }
  return { db: bindings.DB, bucket: bindings.JOURNAL_ASSETS };
}

export async function ensureCloudBackupSchema(db: D1Database) {
  if (!schemaPromise) {
    schemaPromise = db.prepare(`
      CREATE TABLE IF NOT EXISTS journal_backups (
        owner_id TEXT PRIMARY KEY NOT NULL,
        object_key TEXT NOT NULL,
        revision INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        byte_size INTEGER NOT NULL,
        etag TEXT NOT NULL
      )
    `).run().then(() => undefined).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

export async function findCloudBackup(db: D1Database, ownerId: string): Promise<CloudBackupRow | null> {
  const row = await db.prepare(`
    SELECT
      object_key AS objectKey,
      revision,
      updated_at AS updatedAt,
      byte_size AS byteSize,
      etag
    FROM journal_backups
    WHERE owner_id = ?
  `).bind(ownerId).first<CloudBackupRow>();
  return row ?? null;
}

export async function saveCloudBackup(
  db: D1Database,
  ownerId: string,
  objectKey: string,
  metadata: CloudBackupMetadata,
) {
  await db.prepare(`
    INSERT INTO journal_backups (owner_id, object_key, revision, updated_at, byte_size, etag)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(owner_id) DO UPDATE SET
      object_key = excluded.object_key,
      revision = excluded.revision,
      updated_at = excluded.updated_at,
      byte_size = excluded.byte_size,
      etag = excluded.etag
  `).bind(
    ownerId,
    objectKey,
    metadata.revision,
    metadata.updatedAt,
    metadata.byteSize,
    metadata.etag,
  ).run();
}
