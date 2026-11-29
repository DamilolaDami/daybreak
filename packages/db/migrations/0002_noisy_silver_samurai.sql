ALTER TABLE `jobs` ADD `dedupe_key` text;--> statement-breakpoint
CREATE INDEX `jobs_dedupe_idx` ON `jobs` (`dedupe_key`,`status`);--> statement-breakpoint
ALTER TABLE `reviews` ADD `updated_at` integer DEFAULT 0 NOT NULL;