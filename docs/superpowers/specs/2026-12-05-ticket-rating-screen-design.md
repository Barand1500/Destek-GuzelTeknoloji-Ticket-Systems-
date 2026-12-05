# Personel değerlendirme ekranı

Kullanıcı, çözüm sonrası değerlendirme tasarımını onayladı ve müşteri ekranının hazırlanmasını istedi.
Birden fazla personel yanıt verse de tek değerlendirme, çözüm anında atanmış personele aittir.

## Yaklaşım

Mevcut ekip içi anketleri müşteri erişimine açmak yerine bağımsız, yeniden kullanılabilir bir ekran hazırlanır.
Mevcut logo, tema değişkenleri, Lucide ikonları ve düğme biçimleri kullanılır. Yeni bağımlılık eklenmez.

## Bu adımın kapsamı

- Talep numarası, başlık ve personel adı; 1–5 yıldız, isteğe bağlı en fazla 2000 karakter yorum ve gönderme.
- Klavyeyle kullanılabilen yerel radio alanları; yıldız seçilmeden gönderim yok.
- Yükleme, gönderim, teşekkür, önceden yanıtlanmış, süresi dolmuş, yeniden açılmış, geçersiz bağlantı ve hata durumları.
- Mobil/masaüstü ve açık/koyu tema.
- Sadece geliştirmede `/degerlendir/onizleme` adresinden açıkça işaretlenmiş örnek ekran. Gerçek veri veya gönderim yok.
- Ekran, sunucudan gelen durum ve gönderme işlevini prop olarak alır. Kendi başına yetki veya tek oy garantisi vermez.

## Sonraki adımlar

Sunucuda tek oy, yedi günlük bağlantı, personel sabitleme, kanal gönderimi, panel bağlantısı ve raporlar ayrıca uygulanacak.
Bu adım canlı puanlama veya mesaj gönderimini etkinleştirmez. Üretimde sahte değerlendirme yolu açılmaz.

## Doğrulama

Playwright ile klavye seçimi, yalnızca gönderme sonrası teşekkür, çift gönderim engeli, hata sonrası taslağın korunması,
kapalı durumlarda formun bulunmaması ve 320/390/1440 piksel iki tema. TypeScript ve üretim derlemesi.
