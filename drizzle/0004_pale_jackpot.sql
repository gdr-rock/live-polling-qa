CREATE TABLE `rating_answers` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`item_index` integer NOT NULL,
	`participant_id` text NOT NULL,
	`value` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rating_answers_question_item_participant_unique` ON `rating_answers` (`question_id`,`item_index`,`participant_id`);--> statement-breakpoint
CREATE INDEX `rating_answers_question_item_idx` ON `rating_answers` (`question_id`,`item_index`);--> statement-breakpoint
ALTER TABLE `questions` ADD `rating_min` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `questions` ADD `rating_max` integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `rating_item_index` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `rating_sort` text DEFAULT 'original' NOT NULL;