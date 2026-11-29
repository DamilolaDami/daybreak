CREATE TABLE `keyword_ranks` (
	`app_id` text NOT NULL,
	`keyword` text NOT NULL,
	`country` text NOT NULL,
	`date` text NOT NULL,
	`rank` integer,
	`raw_json` text,
	`fetched_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `keyword_ranks_app_kw_country_date` ON `keyword_ranks` (`app_id`,`keyword`,`country`,`date`);--> statement-breakpoint
CREATE TABLE `store_funnel_days` (
	`app_id` text NOT NULL,
	`date` text NOT NULL,
	`source` text NOT NULL,
	`impressions` integer NOT NULL,
	`page_views` integer NOT NULL,
	`gets` integer NOT NULL,
	`raw_json` text,
	`fetched_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `store_funnel_days_app_date_source` ON `store_funnel_days` (`app_id`,`date`,`source`);