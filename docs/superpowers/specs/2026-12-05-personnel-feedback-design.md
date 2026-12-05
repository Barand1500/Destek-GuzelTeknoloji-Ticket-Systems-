# Talep sonrası personel değerlendirmesi

Kullanıcı tam işleyişin tamamlanmasını onayladı. Ekran-only çalışma yerine aşağıdaki bütünlük uygulanır.

- Yeni bir RESOLVED geçişinde o andaki birincil atanmış personel için tek kayıt. CLOSED tek başına tetiklemez. Eski talepler taranmaz.
- Kayıt oluşturma ve mesaj kuyruğu aynı talep güncelleme transaction'ında; dış servis hatası çözüm işlemini geri almaz.
- 32 rastgele baytlık bağlantı, veritabanında SHA-256 özeti; yedi gün; tek atomik oy. Panel aynı kayda yazar.
- Personel adı/kimliği sabitlenir. Kendi müşterisi personel olan taleplere anket oluşturulmaz. Atanmamış talep atlanır.
- Telefon kanalında geçerli cep telefonu varsa SMS, yoksa e-posta. SMS/WhatsApp ilgili numara, EMAIL ilgili adres, FORM form adresi, panel TICKET müşterinin e-postası. Alıcı yoksa yalnızca panel.
- Mevcut kalıcı outbox kullanılır. Gönderim hatası/eksik entegrasyon raporda görünür. Gecikme ve otomatik hatırlatma yok.
- Sonraki kullanıcı onayı: WhatsApp kesin olarak gönderilemezse etkin/geçerli e-posta, o yoksa etkin/geçerli SMS seçilir. Aynı davet ve tek kuyruk kaydı kullanılır. E-posta seçildikten sonra başka kanala geçilmez; sonucu belirsiz WhatsApp hataları da kanal geçişi yapmaz. İmzalı kesin ret bildirimi aynı kurala tabidir.
- Yeniden açılan talep oy kabul etmez; tekrar çözülürse özgün süresi içinde aynı kayıt kullanılır; ikinci mesaj/oy yok. Yanıt korunur.
- Public sayfa talep numarası/başlığı ve personel adını gösterir; müşteri iletişim bilgilerini, yazışmaları ve iç notları göstermez. Kullanılmış public bağlantı yorum veya puanı sızdırmaz. Panel sahibi kendi puanını görebilir.
- Raporlar mevcut yetki/kapsamı korur. Sayfalama, dönem/personel/yıldız/müşteri filtreleri; puan/yorum ve gönderim durumu. Ekip puanları ve yıldız dağılımı.
- Yalnızca yönetici gerekçeyle rapordan çıkarabilir; özgün kayıt ve işlem geçmişi korunur. Tekrar oy hakkı doğmaz.
- Ayrı ayarlar ekranı yok. WhatsApp serbest mesajı mevcut sağlayıcı koşullarıyla denenir; izin dışı gönderim başarısız sayılır ve kaydedilir.

## Yaklaşımlar

Kullanıcı talebe özel tek kullanımlık bağlantıyı seçti; zorunlu oturum/SMS doğrulaması eklenmez. Bağlantıyı elinde tutan kişi ilk oyu verebilir; kimlik doğrulaması garantisi yoktur. Ekip içi mevcut anketler ayrı tutulur.

## Kabul kontrolleri

Veritabanında yeni migration; yarışan oylar ve çözüm/yeniden açma kilidi; kanal alıcısı seçimi; süre ve sahiplik; rapor kapsamı/ortalaması/çıkarma denetimi; public/panel/rapor mobil ve masaüstü uçtan uca testleri. Gerçek müşteriye test mesajı gönderilmez. Sunucuya dağıtım erişim olmadan yapılmış sayılmaz.
