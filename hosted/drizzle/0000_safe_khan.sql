CREATE TABLE `friends` (
	`pair` text PRIMARY KEY NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`created` integer NOT NULL,
	`accepted` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`sender`) REFERENCES `profiles`(`uid`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipient`) REFERENCES `profiles`(`uid`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`uid` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`library` text NOT NULL,
	`avatar` integer NOT NULL,
	`display` text DEFAULT '' NOT NULL,
	`apple` text,
	`note_text` text DEFAULT '' NOT NULL,
	`sharing` integer DEFAULT 0 NOT NULL,
	`updates` integer DEFAULT 0 NOT NULL,
	`email` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profiles_name_unique` ON `profiles` (`name`);