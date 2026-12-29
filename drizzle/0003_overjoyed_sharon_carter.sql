DELETE FROM `sessions`;
--> statement-breakpoint
ALTER TABLE `sessions` RENAME COLUMN `token` TO `token_hash`;--> statement-breakpoint
ALTER TABLE `sessions` DROP INDEX `sessions_token_unique`;--> statement-breakpoint
ALTER TABLE `sessions` MODIFY COLUMN `token_hash` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_token_hash_unique` UNIQUE(`token_hash`);