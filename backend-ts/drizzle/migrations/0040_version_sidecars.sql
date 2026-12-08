-- The charset and collation are set explicitly because drizzle-kit can't
-- express table options. Without them the table takes the server default,
-- which on MySQL 8.4 (staging) is utf8mb4_0900_ai_ci, and the FK to
-- versions.id (utf8mb4_unicode_ci) fails.
CREATE TABLE `version_sidecars` (
	`id` varchar(26) NOT NULL,
	`version_id` varchar(26) NOT NULL,
	`sidecar_type` varchar(255) NOT NULL,
	`sidecar_data` json NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT (NOW(3)),
	`updated_at` datetime(3) NOT NULL DEFAULT (NOW(3)),
	CONSTRAINT `version_sidecars_id` PRIMARY KEY(`id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `version_sidecars` ADD CONSTRAINT `version_sidecars_version_id_versions_id_fk` FOREIGN KEY (`version_id`) REFERENCES `versions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_version_sidecars_version_type` ON `version_sidecars` (`version_id`,`sidecar_type`);