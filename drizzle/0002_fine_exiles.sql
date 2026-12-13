CREATE TABLE `rooms` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`phase` text DEFAULT 'start' NOT NULL,
	`active_question_id` text,
	`accepting` integer DEFAULT 0 NOT NULL,
	`show_results` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `participants` ADD `room_id` text DEFAULT 'main' NOT NULL;--> statement-breakpoint
CREATE INDEX `participants_room_joined_idx` ON `participants` (`room_id`,`joined_explicit`);--> statement-breakpoint
ALTER TABLE `questions` ADD `room_id` text DEFAULT 'main' NOT NULL;--> statement-breakpoint
CREATE INDEX `questions_room_order_idx` ON `questions` (`room_id`,`sort_order`);--> statement-breakpoint
ALTER TABLE `reactions` ADD `room_id` text DEFAULT 'main' NOT NULL;--> statement-breakpoint
CREATE INDEX `reactions_room_created_idx` ON `reactions` (`room_id`,`created_at`);