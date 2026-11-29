CREATE TABLE `crash_issues` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` text NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`short_id` text NOT NULL,
	`title` text NOT NULL,
	`culprit` text,
	`level` text NOT NULL,
	`permalink` text,
	`first_seen` integer NOT NULL,
	`last_seen` integer NOT NULL,
	`events_24h` integer NOT NULL,
	`median_7d` integer NOT NULL,
	`daily_json` text NOT NULL,
	`users` integer NOT NULL,
	`release` text,
	`status` text NOT NULL,
	`signal` text NOT NULL,
	`raw_json` text,
	`synced_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crash_issues_app_source_external` ON `crash_issues` (`app_id`,`source`,`external_id`);