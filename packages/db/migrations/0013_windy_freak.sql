CREATE TABLE `app_test_commands` (
	`app_id` text PRIMARY KEY NOT NULL,
	`argv_json` text NOT NULL,
	`cwd` text DEFAULT '' NOT NULL,
	`timeout_minutes` integer DEFAULT 10 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
