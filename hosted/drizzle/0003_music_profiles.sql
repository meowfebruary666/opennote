ALTER TABLE `profiles` ADD `genres` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `role` text DEFAULT 'member' NOT NULL;--> statement-breakpoint
ALTER TABLE `profiles` ADD `badges` text DEFAULT '[]' NOT NULL;