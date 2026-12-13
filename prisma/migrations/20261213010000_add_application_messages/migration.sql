-- AlterTable
ALTER TABLE `notification_logs` MODIFY COLUMN `event` ENUM(
  'APPLICATION_SUBMITTED',
  'RETURNED_INCOMPLETE',
  'FORWARDED_TO_CHAIRMAN',
  'CLASSIFIED',
  'REVIEWER_ASSIGNED',
  'REVIEW_VOTE_SUBMITTED',
  'REVIEW_COMPLETED',
  'PLENARY_SCHEDULED',
  'FINAL_DECISION_APPROVED',
  'FINAL_DECISION_REVISION',
  'FINAL_DECISION_REJECTED',
  'DEADLINE_REMINDER',
  'REVISION_SUBMITTED',
  'MESSAGE_RECEIVED'
) NOT NULL;

-- CreateTable
CREATE TABLE `application_messages` (
  `id` VARCHAR(191) NOT NULL,
  `applicationId` VARCHAR(191) NOT NULL,
  `senderId` VARCHAR(191) NOT NULL,
  `content` TEXT NOT NULL,
  `attachmentName` VARCHAR(191) NULL,
  `attachmentPath` VARCHAR(191) NULL,
  `attachmentMime` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `application_messages_applicationId_idx`(`applicationId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `application_messages` ADD CONSTRAINT `application_messages_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `application_messages` ADD CONSTRAINT `application_messages_senderId_fkey` FOREIGN KEY (`senderId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
