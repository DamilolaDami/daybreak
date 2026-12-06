CREATE TABLE `app_commands` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` text NOT NULL,
	`label` text NOT NULL,
	`argv_json` text NOT NULL,
	`cwd` text DEFAULT '' NOT NULL,
	`timeout_minutes` integer DEFAULT 10 NOT NULL,
	`mode` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `app_commands_app_idx` ON `app_commands` (`app_id`);