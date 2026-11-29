CREATE TABLE `review_work` (
	`review_id` text PRIMARY KEY NOT NULL,
	`source_key` text NOT NULL,
	`analysis_json` text,
	`draft_body` text,
	`draft_version` integer DEFAULT 0 NOT NULL,
	`draft_model` text,
	`plan_id` text,
	FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE no action
);
