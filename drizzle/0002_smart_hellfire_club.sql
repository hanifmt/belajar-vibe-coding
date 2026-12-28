ALTER TABLE `sessions` ADD `expires_at` timestamp NULL;
--> statement-breakpoint
UPDATE `sessions`
SET `expires_at` = DATE_ADD(`created_at`, INTERVAL 30 DAY)
WHERE `expires_at` IS NULL;
--> statement-breakpoint
ALTER TABLE `sessions` MODIFY `expires_at` timestamp NOT NULL;