CREATE TABLE `journal_backups` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`object_key` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`byte_size` integer NOT NULL,
	`etag` text NOT NULL
);
