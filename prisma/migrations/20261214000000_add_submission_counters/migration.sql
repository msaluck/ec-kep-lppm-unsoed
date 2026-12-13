-- CreateTable
CREATE TABLE `submission_counters` (
  `panelType` ENUM('SAINTEK', 'SOSHUM') NOT NULL,
  `nextNumber` INTEGER NOT NULL DEFAULT 1,
  `updatedAt` DATETIME(3) NOT NULL,
  `updatedBy` VARCHAR(191) NULL,

  PRIMARY KEY (`panelType`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Seed initial rows for SAINTEK and SOSHUM
INSERT INTO `submission_counters` (`panelType`, `nextNumber`, `updatedAt`)
VALUES ('SAINTEK', 1, CURRENT_TIMESTAMP(3)), ('SOSHUM', 1, CURRENT_TIMESTAMP(3));
