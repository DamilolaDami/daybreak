DROP INDEX `sales_days_app_date`;--> statement-breakpoint
ALTER TABLE `sales_days` ADD `store` text DEFAULT 'app_store' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `sales_days_app_store_date` ON `sales_days` (`app_id`,`store`,`date`);