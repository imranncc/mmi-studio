CREATE TABLE `native_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`request` text NOT NULL,
	`state_revision` integer NOT NULL,
	`created_at` integer NOT NULL,
	`completion_key` text,
	`result` text
);
