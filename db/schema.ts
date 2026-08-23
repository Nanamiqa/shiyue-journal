import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const journalBackups = sqliteTable("journal_backups", {
  ownerId: text("owner_id").primaryKey(),
  objectKey: text("object_key").notNull(),
  revision: integer("revision").notNull(),
  updatedAt: integer("updated_at").notNull(),
  byteSize: integer("byte_size").notNull(),
  etag: text("etag").notNull(),
});
