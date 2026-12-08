CREATE TABLE `store_territory_days` (
	`app_id` text NOT NULL,
	`date` text NOT NULL,
	`territory` text NOT NULL,
	`impressions` integer NOT NULL,
	`page_views` integer NOT NULL,
	`gets` integer NOT NULL,
	`raw_json` text,
	`fetched_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `store_territory_days_app_date_territory` ON `store_territory_days` (`app_id`,`date`,`territory`);