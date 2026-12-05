# Personel değerlendirmesi

## Çalışma şekli

Talep yeni bir `RESOLVED` geçişinde birincil atanmış personel adına değerlendirme oluşturur. Doğrudan `CLOSED` işlemi, atanmamış talep ve müşteri hesabı personel olan talepler davet oluşturmaz. Eski çözülmüş talepler taranmaz.

Her talepte tek kayıt vardır. Personel kimliği/adı çözüm anında sabitlenir. Sonraki atama değişiklikleri puanı taşımaz. Birden çok yanıtlayan/atanan personel bulunması ikinci puan oluşturmaz.

Mesaj normal kalıcı gönderim kuyruğuna anında eklenir; harici sağlayıcı çözüm isteğinin içinde beklenmez. Mevcut kuyruk çalışanı mesajları işler. Sağlayıcıdaki teslim süresi için garanti verilmez. Kuyruk sunucu yeniden başlamalarından sonra devam eder; otomatik değerlendirme hatırlatması gönderilmez.

Kanal:

- `PHONE_SUPPORT` kaynaklı telefon (`TICKET`) talepleri: uygun cep telefonu varsa SMS, yoksa e-posta.
- SMS ve WhatsApp: talepteki müşteri numarası; yeni gelen mesajlarda asıl gönderen numarası kaydedilir ve tercih edilir.
- E-posta: gelen e-postanın gönderen adresi kaydedilmişse o adres, aksi halde müşteri e-postası.
- Form: formda verilen e-posta; panel talepleri: kayıtlı müşteri e-postası.
- İletişim bilgisi yoksa mesaj gönderilmez; müşteri hesabının sahibi panelden değerlendirebilir. Yanıt yokluğu sıfır puan değildir.

SMS mevcut Netgsm entegrasyonunu kullanır; Türkiye cep telefonu biçimi gerekir. Farklı ülke veya geçersiz numara, sağlayıcı hatası olarak kaydedilir; otomatik başka kanala geçilmez.

## Bağlantı ve oy güvenliği

Bağlantı 32 rastgele bayt taşır. Ana tabloda SHA-256 özeti tutulur. Kuyruğun davet metni AES-256-GCM ile `JWT_ACCESS_SECRET` üzerinden türetilmiş ayrı anahtarla şifrelenir. Ham bağlantı raporlara veya işlem geçmişine yazılmaz. Anahtar değişirse bekleyen şifreli davetler çözülemez; anahtar değişikliği mevcut diğer şifreli ayarlarla birlikte planlanmalıdır.

Bağlantı yedi gün geçerlidir. Public sayfada müşteri kimliği, iletişim bilgisi, yazışmalar ve iç notlar görünmez; talep numarası/başlığı ve personel adı görünür. Bağlantı bir defa puan gönderebilir. Kullanılmış public bağlantı eski yorumu veya puanı göstermez. Panelde yalnızca tam talep sahibi müşteri kendi yanıtını görebilir; üst müşteri olmak oy hakkı vermez.

Public bağlantıyı elinde tutan kişi ilk oyu verebilir. Oturum veya SMS kodu ile kimlik doğrulama bu tasarımda yoktur. Bu nedenle bağlantının başkasına iletilmesi tümüyle engellenemez.

Panel ve public gönderim aynı talep kilidini kullanır. Puan 1–5 tam sayı, yorum en çok 2000 karakterdir. Talep yeniden açıldığında yanıt verilemez; tekrar çözülürse aynı bağlantı ilk süresi içinde kullanılabilir. İkinci davet gönderilmez. Mevcut yanıt değişmez. Gönderilmeden önce yeniden açılmış, yanıtlanmış, silinmiş veya süresi dolmuş davetin kuyruk işi iptal edilir.

## WhatsApp yapılandırması

Mevcut WhatsApp entegrasyonu etkin olmalıdır. Hizmet penceresi dışındaki gönderimler için Meta'da onaylanmış bir şablon gerekir:

```dotenv
WHATSAPP_FEEDBACK_TEMPLATE_NAME=onayli_sablon_adi
WHATSAPP_FEEDBACK_TEMPLATE_LANGUAGE=tr
```

Şablon gövdesi tek metin parametresi kabul etmelidir; bu parametre talep numarası, personel adı ve bağlantıyı içeren davet metnidir. Kimlik doğrulama veya kredi şablonları yeniden kullanılmaz.

Şablon yoksa yalnızca doğru müşteri numarasından gelen doğrulanabilir son mesajın 24 saatlik penceresinde serbest mesaj denenir. Eski kayıtlarda gönderen numarası kayıtlı değilse pencere varsayılmaz; onaylı şablon gerekir.

WhatsApp kesin olarak gönderilemezse (süre/şablon/numara/bağlantı yapılandırması veya bilinen kesin sağlayıcı reddi) sistem önce etkin SMTP bağlantısı ve geçerli müşteri e-postası arar. Bunlar yoksa etkin SMS bağlantısı ve geçerli Türkiye cep telefonu aranır. Yalnızca tek alternatif seçilir. Aynı davet bağlantısı ve aynı kuyruk kaydı kullanılır; geçiş işlem geçmişine yazılır ve rapor yeni gönderim kanalını gösterir.

E-posta seçildikten sonra başarılı veya başarısız olması SMS gönderimi başlatmaz. Zaman aşımı, bağlantı kopması, geçici sağlayıcı hatası veya sonucu belirsiz gönderimde kanal değiştirilmez; mevcut WhatsApp yeniden deneme düzeni kullanılır. Yeniden deneme hakkının bitmesi tek başına alternatif kanala geçme nedeni değildir. İmzalı WhatsApp başarısızlık bildirimi de yalnızca bilinen kesin ret kodlarında bir kez geçiş yapabilir. Geç gelen WhatsApp bildirimleri e-postanın gönderim durumunu değiştiremez. Uygun alternatif yoksa hata raporda kalır.

## Raporlar

`Raporlar > Değerlendirmeler`: dönem, personel, puan ve müşteri araması; kayıt sayısı/sunucu sayfalaması; puan, yorum, talep bağlantısı ve gönderim durumu/hatası. Puanlanan kayıtlar gönderim tarihine değil yanıt tarihine göre döneme girer; yanıtlanmamış davetler oluşturulma tarihine göre listelenir.

Ekip performansı ve kişi raporundaki ortalama, oy sayısı ve dağılım seçili döneme aittir. Yanıtlanmamış ve hariç tutulmuş kayıtlar ortalamaya katılmaz. Kapsam/yetki kontrolleri sunucudadır. `OWN` kapsamı geçmişte puanlanan personel kimliğini izler; sonraki talep ataması puanı başka personele taşımaz.

Yalnızca rapor yetkili yönetici en az 10 karakter gerekçeyle bir yanıtı rapordan çıkarabilir. Puan, yorum, gerekçe, yönetici ve işlem geçmişi korunur. Çıkarma yeni oy hakkı oluşturmaz.

## Sunucuya uygulama

Bu çalışma uzak sunucuya dağıtım yapmaz. Güncel kaynak dosyaları ve migration dizini sunucuya alınmalıdır. Proje kökünde:

```sh
npm ci
npm run db:migrate -w backend
npm run build -w backend
npm run build -w frontend
npm run server:restart
```

Önce migration başarılı olmalıdır. Gerekli migration: `backend/prisma/mysql/migrations/20261205120000_personnel_feedback/migration.sql`. Frontend derleme çıktısı mevcut yayın düzenine göre alınmalıdır. `backend/.env` içindeki `FRONTEND_URL` müşterinin erişebildiği gerçek HTTPS adresi olmalıdır; gizli anahtarlar frontend'e taşınmamalıdır.

Canlıya geçince gerçek bir müşteri yerine kontrol ettiğiniz bir müşteri hesabıyla çözüm, bağlantı, tek oy ve gönderim durumu doğrulanmalıdır. Sağlayıcı hesapları ve Meta onayı yerel sahte sağlayıcı testleriyle doğrulanmış sayılmaz.
