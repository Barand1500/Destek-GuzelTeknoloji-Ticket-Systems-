-- READ ONLY. Run against the intended production database before resetting.
SELECT DATABASE() AS selected_database, VERSION() AS mysql_version;
SELECT 'Personeller' AS item, COUNT(*) AS count FROM `User` WHERE `role` <> 'CUSTOMER'
UNION ALL SELECT 'Musteriler ve kisiler', COUNT(*) FROM `User` WHERE `role` = 'CUSTOMER'
UNION ALL SELECT 'Talepler', COUNT(*) FROM `Conversation`
UNION ALL SELECT 'Mesajlar', COUNT(*) FROM `ConversationMessage`
UNION ALL SELECT 'Siparisler', COUNT(*) FROM `CreditOrder`
UNION ALL SELECT 'Anlasmalar', COUNT(*) FROM `Agreement`
UNION ALL SELECT 'Projeler (korunacak)', COUNT(*) FROM `Website`
UNION ALL SELECT 'Departmanlar (korunacak)', COUNT(*) FROM `Department`
UNION ALL SELECT 'Yetenek tanimlari (korunacak)', COUNT(*) FROM `SkillDefinition`
UNION ALL SELECT 'Rehber dosyalari (korunacak)', COUNT(*) FROM `ProjectGuideFile`;
-- Nonzero values below require checking provider-side state before deletion.
SELECT 'Otomatik yenileme' AS check_name, COUNT(*) AS count FROM `CreditSubscription` WHERE `autoRenew` = 1
UNION ALL SELECT 'Banka talimati', COUNT(*) FROM `AkbankRecurringInstruction`
UNION ALL SELECT 'Bekleyen odeme denemesi', COUNT(*) FROM `CreditPaymentAttempt` WHERE `status` = 'PENDING'
UNION ALL SELECT 'Devam eden iade', COUNT(*) FROM `PaymentReversal` WHERE `status` = 'PENDING';
