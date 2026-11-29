CREATE TABLE `review_replies` (
	`id` text PRIMARY KEY NOT NULL,
	`review_id` text NOT NULL,
	`draft_body` text NOT NULL,
	`final_body` text NOT NULL,
	`posted_at` integer,
	`model` text,
	`approved_by` text,
	FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON UPDATE no action ON DELETE cascade
);
