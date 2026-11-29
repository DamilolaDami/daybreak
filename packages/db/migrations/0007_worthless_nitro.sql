CREATE TABLE `sales_days` (
	`app_id` text NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`raw_json` text,
	`fetched_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_days_app_date` ON `sales_days` (`app_id`,`date`);