ALTER TABLE `plan_steps` ADD `title` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `plan_steps` ADD `detail` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `plan_steps` ADD `change` text DEFAULT 'create' NOT NULL;--> statement-breakpoint
ALTER TABLE `plan_steps` ADD `group_label` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `plans` ADD `title` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `plans` ADD `confirmed_json` text;