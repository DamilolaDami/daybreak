CREATE TABLE `agent_memory` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` text,
	`text` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agent_memory_app_idx` ON `agent_memory` (`app_id`);