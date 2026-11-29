ALTER TABLE `apps` ADD `asc_credential_id` text REFERENCES credentials(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `apps` ADD `play_credential_id` text REFERENCES credentials(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `credentials` ADD `detail` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `credentials` ADD `fingerprint` text DEFAULT '' NOT NULL;