-- Destek: selective operational-data reset. MySQL/InnoDB.
-- DESTRUCTIVE: back up the database AND uploads first; stop the API/workers.
-- Run with mysql batch input WITHOUT --force. Any SQL error must stop execution.
-- Settings, staff, roles, projects, guides, shared files, catalogs and templates survive.
-- Survey/announcement definitions survive; customer participation is removed.
-- SQL removes attachment metadata, NOT physical files. Never delete the uploads folder wholesale.

USE `guzelteknoloji-destek-db`;
SET SESSION time_zone = '+00:00';
START TRANSACTION;

-- Preserve configuration except the intentional new inbound-message cutoff.
UPDATE `IntegrationSettings` SET `incomingMessagesSince` = UTC_TIMESTAMP(3), `updatedAt` = UTC_TIMESTAMP(3) WHERE `id` = 'default';
DELETE FROM `ImapSyncRetry`;
UPDATE `ImapSyncState` SET `leaseToken` = NULL, `leaseUntil` = NULL;

DELETE FROM `Notification`;
DELETE FROM `ActivityLog`;
DELETE FROM `TicketFeedback`;
DELETE FROM `OutboundMessage`;
DELETE FROM `FormAccess`;
DELETE FROM `FormLoginChallenge`;
DELETE FROM `FormEmailSession`;
DELETE FROM `FormRequest`;
DELETE FROM `IncomingEmail`;
DELETE FROM `ExternalMessage`;
DELETE FROM `ConversationMessageMention`;
DELETE FROM `ConversationAttachment`;
DELETE FROM `ConversationMessage`;
DELETE FROM `ConversationParticipant`;
DELETE FROM `ConversationAssignee`;
DELETE FROM `ConversationTag`;
DELETE FROM `CreditCharge`;
DELETE FROM `Conversation`;

DELETE FROM `CreditRefundRequest`;
DELETE FROM `PaymentReversal`;
DELETE FROM `PaymentCheckoutSession`;
DELETE FROM `PaymentStoredMethod`;
DELETE FROM `AkbankRecurringInstruction`;
DELETE FROM `CreditPaymentAttempt`;
DELETE FROM `CreditOrder`;
DELETE FROM `CreditAlertReceipt`;
DELETE FROM `CreditSubscription`;
DELETE FROM `Agreement`;

-- Retain staff accounts, their sessions, department membership and skills.
DELETE s FROM `Session` s INNER JOIN `User` u ON u.`id` = s.`userId` WHERE u.`role` = 'CUSTOMER';
DELETE p FROM `PasswordReset` p INNER JOIN `User` u ON u.`id` = p.`userId` WHERE u.`role` = 'CUSTOMER';
DELETE FROM `CustomerLoginChallenge`;
DELETE FROM `CustomerAttachment`;
DELETE r FROM `SavedReply` r INNER JOIN `User` u ON u.`id` = r.`authorId` WHERE u.`role` = 'CUSTOMER';
DELETE r FROM `SurveyRecipient` r INNER JOIN `User` u ON u.`id` = r.`userId` WHERE u.`role` = 'CUSTOMER';
DELETE r FROM `SurveyResponse` r INNER JOIN `User` u ON u.`id` = r.`userId` WHERE u.`role` = 'CUSTOMER';
DELETE d FROM `AnnouncementDelivery` d INNER JOIN `User` u ON u.`id` = d.`userId` WHERE u.`role` = 'CUSTOMER';
-- Remove family links before deleting parent and child accounts together.
UPDATE `User` SET `parentCustomerId` = NULL WHERE `parentCustomerId` IN (SELECT `id` FROM (SELECT `id` FROM `User` WHERE `role` = 'CUSTOMER') reset_customers);
DELETE FROM `User` WHERE `role` = 'CUSTOMER';

COMMIT;

-- DDL implicitly commits; intentionally run only AFTER the successful deletion transaction.
ALTER TABLE `Conversation` AUTO_INCREMENT = 1;
ALTER TABLE `CreditOrder` AUTO_INCREMENT = 1;

SELECT 'Conversation' AS table_name, COUNT(*) AS remaining FROM `Conversation`
UNION ALL SELECT 'Customer', COUNT(*) FROM `User` WHERE `role` = 'CUSTOMER'
UNION ALL SELECT 'CreditOrder', COUNT(*) FROM `CreditOrder`
UNION ALL SELECT 'Agreement', COUNT(*) FROM `Agreement`
UNION ALL SELECT 'ActivityLog', COUNT(*) FROM `ActivityLog`
UNION ALL SELECT 'Notification', COUNT(*) FROM `Notification`;
SHOW TABLE STATUS FROM `guzelteknoloji-destek-db` LIKE 'Conversation';
SHOW TABLE STATUS FROM `guzelteknoloji-destek-db` LIKE 'CreditOrder';
