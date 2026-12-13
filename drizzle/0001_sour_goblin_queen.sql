ALTER TABLE `participants` ADD `joined_explicit` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `answers_question_idx` ON `answers` (`question_id`);--> statement-breakpoint
CREATE INDEX `reactions_created_idx` ON `reactions` (`created_at`);