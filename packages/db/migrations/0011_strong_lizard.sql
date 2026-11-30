ALTER TABLE `jobs` ADD `created_at` integer;--> statement-breakpoint
ALTER TABLE `jobs` ADD `started_at` integer;--> statement-breakpoint
ALTER TABLE `jobs` ADD `finished_at` integer;--> statement-breakpoint
ALTER TABLE `jobs` ADD `last_error_code` text;